// Cravings server core: area scanning, menu reading, catalog, live details, limits.
import { getDb } from "./db.js";
import { google, claude, web } from "./providers.js";
import { TAGS, FAMILIES, FOOD_TYPES, familyFromTypes, kindOf, chainOf, FAST_CHAINS } from "./vocab.js";

const env = process.env;
export const SB_URL = () => String(env.SUPABASE_URL || "").trim().replace(/\/rest\/v1\/?$/, "").replace(/\/+$/, "");
export const CFG = {
  free: +(env.FREE_PICKS_PER_DAY || 5),
  maxDetails: +(env.MAX_DETAIL_LOOKUPS_PER_DAY || 500),
  maxBuilds: +(env.MAX_MENU_BUILDS_PER_DAY || 400),
  radius: +(env.DEFAULT_RADIUS_MI || 10),
  rescanDays: 60, rebuildDays: 120,
  // background search: menus it may read per day on its own (each costs about 3-5 cents). 0 = free only:
  // it just finds places, and menus get read when someone visits the area.
  sweepPerDay: +(env.SWEEP_MENUS_PER_DAY ?? 0),
  sweepExtraMi: +(env.SWEEP_RING_MILES ?? env.SWEEP_EXTRA_MILES ?? 10), // each ring adds this many miles
  sweepMaxMi: +(env.SWEEP_MAX_MILES ?? 50), // ...until it reaches this far from each area
  // starting areas, "lat,lng,miles;..." (default: Dunn, NC and Long Neck, DE)
  sweepSeeds: String(env.SWEEP_SEEDS ?? "35.3063,-78.6089,10;38.6207,-75.1514,10")
};
const day = () => new Date().toISOString().slice(0, 10);

/* ---------------- http helpers (work on Vercel and in dev/server.js) ---------------- */
export function send(res, code, obj) { res.statusCode = code; res.setHeader("Content-Type", "application/json"); res.setHeader("Cache-Control", "no-store"); res.end(JSON.stringify(obj)); }
export async function body(req) {
  if (req.body && typeof req.body === "object") return req.body;
  if (typeof req.body === "string") { try { return JSON.parse(req.body); } catch { return {}; } }
  let s = ""; for await (const c of req) { s += c; if (s.length > 3e5) break; }
  try { return JSON.parse(s || "{}"); } catch { return {}; }
}
export function query(req) { return Object.fromEntries(new URL(req.url, "http://x").searchParams); }
export function handler(fn) {
  return async (req, res) => {
    try { await fn(req, res); }
    catch (e) {
      if (!e.status) console.error(e);
      const why = e.status ? null : dbWhy(e);
      if (why) return send(res, 503, { error: "Cravings can’t reach its database: " + why });
      send(res, e.status || 500, { error: e.status ? e.message : "Something went wrong. Try again." });
    }
  };
}
// Turns a database failure into a plain fix (never includes any key).
export function dbWhy(e) {
  const m = String((e && e.message) || "");
  if (!process.env.SUPABASE_URL || !process.env.SUPABASE_SERVICE_KEY) {
    if (process.env.DB_FILE || process.env.MOCK === "1") return null;
    return "SUPABASE_SERVICE_KEY isn’t set in Vercel. Check the name is spelled exactly SUPABASE_SERVICE_KEY, then redeploy.";
  }
  if (!m.startsWith("db ")) return null;
  const K = String(process.env.SUPABASE_SERVICE_KEY).trim();
  if (K.startsWith("sb_publishable_") || K === String(process.env.SUPABASE_ANON_KEY || "").trim()) return "SUPABASE_SERVICE_KEY in Vercel has the publishable key. It needs the secret key (it starts with sb_secret_). Paste that, save, then redeploy.";
  const st = (m.match(/ (\d{3}) /) || [])[1] || "?";
  if (/PGRST20[25]|could not find the (table|function)|does not exist|42P01|42883/i.test(m)) return "its tables aren’t set up. In Supabase, open SQL Editor, paste all of schema.sql and tap Run.";
  if (/42501|permission denied/i.test(m)) return "the secret key isn’t allowed to use the tables. In Supabase SQL Editor, run the newest schema.sql again.";
  if (st === "401" || st === "403" || /api key|apikey|jwt|unauthori[sz]ed/i.test(m)) return "Supabase turned down the key in SUPABASE_SERVICE_KEY. In Vercel, paste the Supabase secret key (it starts with sb_secret_), save, then redeploy.";
  return "database error " + st + ". Try again in a minute.";
}
export function fail(status, message) { const e = new Error(message); e.status = status; throw e; }

/* ---------------- sign-in check (Supabase access token) ---------------- */
const authCache = new Map();
export async function requireUser(req) {
  const h = req.headers.authorization || req.headers.Authorization || "";
  const tok = h.startsWith("Bearer ") ? h.slice(7) : "";
  if (!tok) fail(401, "Please sign in.");
  if (env.MOCK === "1") { const m = tok.match(/^test-([0-9a-f-]{36})(?:\.([A-Za-z0-9_-]+))?$/); if (!m) fail(401, "Please sign in."); let email = "tester@example.com"; try { if (m[2]) email = Buffer.from(m[2], "base64url").toString("utf8"); } catch (e) {} return { id: m[1], email }; }
  const c = authCache.get(tok); if (c && c.exp > Date.now()) return c.user;
  const r = await fetch(SB_URL() + "/auth/v1/user", { headers: { apikey: String(env.SUPABASE_ANON_KEY || "").trim(), Authorization: "Bearer " + tok }, signal: AbortSignal.timeout(6000) });
  if (!r.ok) fail(401, "Your sign-in expired. Please sign in again.");
  const u = await r.json(), user = { id: u.id, email: u.email || "" };
  authCache.set(tok, { user, exp: Date.now() + 5 * 60e3 }); if (authCache.size > 5000) authCache.clear();
  return user;
}

/* ---------------- grid: the area is split into ~1.7 x 1.6 mile boxes ---------------- */
const LAT = 0.025, LNG = 0.03;
export function cellId(lat, lng) { return Math.floor(lat / LAT) + ":" + Math.floor(lng / LNG); }
export function cellBox(id) { const [a, b] = id.split(":").map(Number); return { lo: [a * LAT, b * LNG], hi: [(a + 1) * LAT, (b + 1) * LNG] }; }
export function cellCenter(id) { const b = cellBox(id); return [(b.lo[0] + b.hi[0]) / 2, (b.lo[1] + b.hi[1]) / 2]; }
export function miles(a, b, c, d) { const r = x => x * Math.PI / 180, dl = r(c - a), dn = r(d - b), h = Math.sin(dl / 2) ** 2 + Math.cos(r(a)) * Math.cos(r(c)) * Math.sin(dn / 2) ** 2; return 2 * 3958.8 * Math.asin(Math.sqrt(h)); }
export function cellsWithin(lat, lng, mi) {
  const dLat = mi / 69, dLng = mi / (69 * Math.cos(lat * Math.PI / 180)), out = [];
  for (let a = Math.floor((lat - dLat) / LAT); a <= Math.floor((lat + dLat) / LAT); a++)
    for (let b = Math.floor((lng - dLng) / LNG); b <= Math.floor((lng + dLng) / LNG); b++) {
      const id = a + ":" + b, [y, x] = cellCenter(id), d = miles(lat, lng, y, x);
      if (d <= mi + 1.2) out.push({ id, d });
    }
  return out.sort((p, q) => p.d - q.d).map(x => x.id);
}

/* ---------------- 1. scan: find every food and coffee place in a box (free) ---------------- */
const QUERIES = ["restaurants", "coffee shop", "bakery", "dessert ice cream", "fast food", "bar and grill"];
export async function scanCell(id) {
  const db = await getDb(), g = await google(), box = cellBox(id), found = new Map();
  await db.ensureCell(id);
  const add = (ids, b) => { const c = [(b.lo[0] + b.hi[0]) / 2, (b.lo[1] + b.hi[1]) / 2]; for (const p of ids) if (!found.has(p)) found.set(p, c); };
  await Promise.all(QUERIES.map(async q => {
    const ids = await g.idsInBox(q, box); add(ids, box);
    if (ids.length >= 60) { // busy area: split this box into 4 and search each, so nothing gets cut off
      const mLat = (box.lo[0] + box.hi[0]) / 2, mLng = (box.lo[1] + box.hi[1]) / 2;
      const subs = [[box.lo, [mLat, mLng]], [[box.lo[0], mLng], [mLat, box.hi[1]]], [[mLat, box.lo[1]], [box.hi[0], mLng]], [[mLat, mLng], box.hi]].map(([lo, hi]) => ({ lo, hi }));
      for (const sb of subs) add(await g.idsInBox(q, sb), sb);
    }
  }));
  await db.addPlaces([...found].map(([place_id, c]) => ({ place_id, cell: id, lat: +c[0].toFixed(5), lng: +c[1].toFixed(5) })));
  await db.markCell(id, found.size);
  return found.size;
}

/* ---------------- 2. read each place's own menu, once ---------------- */
function decode(s) { return s.replace(/&nbsp;/g, " ").replace(/&amp;/g, "&").replace(/&quot;/g, '"').replace(/&#0?39;|&apos;|&rsquo;|&#8217;/g, "'").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&#(\d+);/g, (_, n) => String.fromCharCode(+n)); }
export function htmlToText(html) {
  const ld = [...html.matchAll(/<script[^>]+application\/ld\+json[^>]*>([\s\S]*?)<\/script>/gi)].map(m => m[1]).join("\n").slice(0, 20000);
  let t = html.replace(/<(script|style|noscript|svg|iframe)[\s\S]*?<\/\1>/gi, " ").replace(/<!--[\s\S]*?-->/g, " ")
    .replace(/<(br|\/p|\/li|\/h\d|\/div|\/tr|\/td|\/section|\/article|\/dt|\/dd)[^>]*>/gi, "\n").replace(/<[^>]+>/g, " ");
  t = decode(t).replace(/[ \t\r\f\v]+/g, " ").replace(/\n\s*/g, "\n").replace(/\n{2,}/g, "\n").trim();
  return (ld ? t + "\n" + ld : t);
}
export function menuLinks(html, base) {
  const out = []; let host; try { host = new URL(base).hostname.replace(/^www\./, ""); } catch { return out; }
  for (const m of html.matchAll(/<a\b[^>]*href=["']([^"'#]+)["'][^>]*>([\s\S]*?)<\/a>/gi)) {
    const text = m[2].replace(/<[^>]+>/g, " ").toLowerCase(), href = m[1];
    if (!/menu|food|drinks|eat|dine|order online/.test(text + " " + href.toLowerCase())) continue;
    let u; try { u = new URL(href, base); } catch { continue; }
    if (!/^https?:$/.test(u.protocol)) continue;
    const sameSite = u.hostname.replace(/^www\./, "").endsWith(host);
    if (!sameSite && !/\.pdf(\?|$)/i.test(u.pathname)) continue;
    const s = u.toString(); if (!out.includes(s) && s !== base) out.push(s);
  }
  return out.sort((a, b) => (/menu/i.test(b) ? 1 : 0) - (/menu/i.test(a) ? 1 : 0)).slice(0, 3);
}
export function norm(s) { return String(s || "").toLowerCase().normalize("NFKD").replace(/[̀-ͯ]/g, "").replace(/[^a-z0-9]+/g, " ").trim(); }
// Anti-invention guard: a dish must actually appear in the menu text we fetched.
export function onMenu(name, src) {
  const n = norm(name); if (!n) return false;
  if (src.includes(n)) return true;
  const w = n.split(" ").filter(x => x.length > 2); if (!w.length) return false;
  return w.filter(x => src.includes(x)).length / w.length >= 0.75;
}

const MENU_SYSTEM = `You read restaurant and coffee shop menus for a food-picking app.
Return ONLY a JSON object, no other text:
{"name": "restaurant name exactly as the page writes it, or null",
 "dishes": [{"name": "...", "desc": "short plain description using only what the menu says", "tags": "space separated tags", "family": "..."}],
 "typical_main_price": number or null}
Rules:
- Only items that are actually printed on the page. Never invent, rename or guess items. Copy each name as written.
- Up to 30 items: the signature items, the main dishes, and for cafes the drinks and bakery items. Skip sides like "extra sauce", kids' sizes, modifiers and alcohol-only lists.
- tags: choose ONLY from: ${[...TAGS].join(" ")}. Use 4-10 tags per item. Always include exactly one of hot/cold. Use "veg" only when the item has no meat or seafood. Drinks get "drink"; coffee drinks get "coffee"; breakfast items get "bfast"; desserts get "dessert".
- family: choose ONE from: ${FAMILIES.join(" ")}. Coffee and tea drinks are "coffee". Donuts, pastries, ice cream and cakes are "sweets".
- typical_main_price: the usual price of a main item in US dollars if prices are printed, else null.
- If the page has no menu items at all, return {"name": null, "dishes": [], "typical_main_price": null}.`;

function cleanDish(d, fallbackFamily) {
  if (!d || typeof d.name !== "string") return null;
  const name = d.name.replace(/\s+/g, " ").trim().slice(0, 80); if (name.length < 2) return null;
  let tags = String(d.tags || "").toLowerCase().split(/\s+/).filter(t => TAGS.has(t));
  if (!tags.includes("hot") && !tags.includes("cold")) tags.push(tags.includes("drink") && !tags.includes("coffee") ? "cold" : "hot");
  if (tags.includes("veg") && tags.some(t => ["beef", "chicken", "pork", "seafood", "shellfish"].includes(t))) tags = tags.filter(t => t !== "veg");
  const family = FAMILIES.includes(d.family) ? d.family : (fallbackFamily || "snack");
  return { name, descr: String(d.desc || "").replace(/\s+/g, " ").trim().slice(0, 140), tags: [...new Set(tags)].join(" "), family };
}

export async function readMenu(url, fallbackFamily) {
  const w = await web(), c = await claude();
  const first = await w.get(url).catch(() => null);
  if (!first) return { dishes: [], reason: "site-unreachable" };
  let texts = [], pdf = null;
  if (first.pdf) pdf = first.pdf;
  else {
    texts.push(htmlToText(first.html));
    for (const link of menuLinks(first.html, first.url)) {
      const p = await w.get(link).catch(() => null); if (!p) continue;
      if (p.pdf) { if (!pdf) pdf = p.pdf; } else texts.push(htmlToText(p.html));
      if (texts.join("\n").length > 60000) break;
    }
  }
  const text = texts.join("\n\n").slice(0, 60000);
  if (!pdf && text.length < 200) return { dishes: [], reason: "no-text" };
  const content = [];
  if (pdf) content.push({ type: "document", source: { type: "base64", media_type: "application/pdf", data: pdf } });
  if (text) content.push({ type: "text", text: "Menu page text:\n\n" + text });
  content.push({ type: "text", text: "Extract the menu as JSON now." });
  const out = await c.read(MENU_SYSTEM, content);
  let j; try { j = JSON.parse(out.slice(out.indexOf("{"), out.lastIndexOf("}") + 1)); } catch { return { dishes: [], reason: "bad-json" }; }
  const src = norm(text), seen = new Set(), dishes = [];
  for (const d of (j.dishes || []).slice(0, 40)) {
    const x = cleanDish(d, fallbackFamily); if (!x) continue;
    const key = norm(x.name); if (seen.has(key)) continue;
    if (!pdf && !onMenu(x.name, src)) continue; // never keep an item we can't find on the page
    seen.add(key); dishes.push({ ...x, source: pdf && !onMenu(x.name, src) ? "menu-pdf" : "menu" });
  }
  const nm = typeof j.name === "string" && j.name.trim() && (pdf || src.includes(norm(j.name))) ? j.name.trim().slice(0, 80) : null;
  const price = +j.typical_main_price;
  const band = price > 0 ? (price < 12 ? 1 : price < 25 ? 2 : 3) : 0;
  return { dishes: dishes.slice(0, 30), name: nm, band };
}

const BUILD_FIELDS = ["id", "displayName", "websiteUri", "primaryType", "types", "businessStatus"]; // Enterprise tier (websiteUri)
export async function buildPlace(p) {
  const db = await getDb(), g = await google();
  const n = await db.bump("g:builds:" + day());
  if (n > CFG.maxBuilds) return "capped";
  try {
    const d = await g.details(p.place_id, BUILD_FIELDS);
    if (!d || d.businessStatus === "CLOSED_PERMANENTLY") { await db.updatePlace(p.place_id, { status: "closed", built_at: new Date().toISOString() }); return "closed"; }
    const types = d.types || [];
    if (!types.some(t => FOOD_TYPES.has(t))) { await db.updatePlace(p.place_id, { status: "skip", built_at: new Date().toISOString() }); return "skip"; }
    const family = familyFromTypes(d.primaryType, types), kind = kindOf(family);
    const name = d.displayName && d.displayName.text;
    const ch = chainOf(name);
    const fast = d.primaryType === "fast_food_restaurant" || types.includes("fast_food_restaurant") || !!(ch && FAST_CHAINS.has(ch.slug));
    if (ch) { // chains: read the menu once, reuse everywhere
      let chain = await db.getChain(ch.slug);
      const chainOld = chain && chain.built_at && (Date.now() - Date.parse(chain.built_at)) / 864e5 > CFG.rebuildDays;
      if (!chain || chain.status !== "ready" || chainOld) {
        const m = d.websiteUri ? await readMenu(d.websiteUri, family) : { dishes: [] };
        if (m.dishes.length >= 2) { await db.upsertChain({ slug: ch.slug, name: ch.name, status: "ready", built_at: new Date().toISOString() }); await db.replaceDishes({ chain: ch.slug }, m.dishes); chain = { status: "ready" }; }
        else if (chainOld) await db.upsertChain({ slug: ch.slug, name: ch.name, status: "ready", built_at: new Date().toISOString() }); // keep the old menu
        else await db.upsertChain({ slug: ch.slug, name: ch.name, status: "new" });
      }
      await db.updatePlace(p.place_id, { status: chain && chain.status === "ready" ? "ready" : "nomenu", chain: ch.slug, site_name: ch.name, family, kind, fast, built_at: new Date().toISOString() });
      return "chain";
    }
    if (!d.websiteUri) { await db.updatePlace(p.place_id, { status: "nomenu", family, kind, fast, built_at: new Date().toISOString() }); return "nomenu"; }
    const m = await readMenu(d.websiteUri, family);
    if (m.dishes.length >= 2) {
      const fams = {}; for (const x of m.dishes) fams[x.family] = (fams[x.family] || 0) + 1;
      const top = Object.entries(fams).sort((a, b) => b[1] - a[1])[0][0];
      await db.replaceDishes({ place_id: p.place_id }, m.dishes);
      await db.updatePlace(p.place_id, { status: "ready", family: family || top, kind: kindOf(family || top), fast, site_name: m.name, price_band: m.band || (kind === "coffee" ? 1 : 0), built_at: new Date().toISOString() });
      return "ready";
    }
    await db.updatePlace(p.place_id, { status: "nomenu", family, kind, fast, built_at: new Date().toISOString() });
    return "nomenu";
  } catch (e) {
    console.error("build", p.place_id, e.message);
    if (serviceDown(e)) return "paused"; // e.g. Claude credit ran out: try this place again later, no strike
    const tries = (p.tries || 0) + 1;
    await db.updatePlace(p.place_id, { tries, status: tries >= 3 ? "error" : "new" });
    return "error";
  }
}

const serviceDown = e => /^claude (401|402|403|429|5\d\d)|^claude 400 .*(credit|billing)|^google details (401|403|429|5\d\d)/i.test(String((e && e.message) || ""));
const stop = r => r.includes("capped") || r.includes("paused");

/* ---------------- 3. do as much area work as fits in the time budget ---------------- */
export async function work(lat, lng, mi, budgetMs = 8000) {
  const t0 = Date.now(), db = await getDb(), cells = cellsWithin(lat, lng, mi);
  const known = new Map((await db.getCells(cells)).map(c => [c.id, c]));
  const stale = c => { const k = known.get(c); return !k || !k.scanned_at || (Date.now() - Date.parse(k.scanned_at)) / 864e5 > CFG.rescanDays; };
  const todo = cells.filter(stale);
  // scan nearest boxes first, a few at a time
  let scanErr = null, scannedNow = 0;
  for (let i = 0; i < todo.length && Date.now() - t0 < budgetMs * 0.55; i += 4)
    await Promise.all(todo.slice(i, i + 4).map(c => scanCell(c).then(() => { scannedNow++; }).catch(e => { console.error("scan", c, e.message); scanErr = scanErr || e.message; })));
  const everScanned = cells.length - todo.length + scannedNow;
  if (scanErr && !everScanned) fail(502, "Google Maps search isn't working yet. Google said: " + String(scanErr).replace(/key=[^&\s]+/g, "key=…").slice(0, 260));
  // then read menus, nearest first, 6 at a time
  let built = 0;
  while (Date.now() - t0 < budgetMs - 2500) {
    const near = cells.slice(0, 60), batch = await db.placesToBuild(near, 6);
    const more = batch.length ? batch : await db.placesToBuild(cells, 6);
    if (!more.length) break;
    const r = await Promise.all(more.map(buildPlace)); built += more.length;
    if (stop(r)) break;
  }
  // then refresh menus older than rebuildDays in this area
  while (Date.now() - t0 < budgetMs - 2500) {
    const old = await db.placesToRefresh(new Date(Date.now() - CFG.rebuildDays * 864e5).toISOString(), 4, cells.slice(0, 150));
    if (!old.length) break;
    const r = await Promise.all(old.map(buildPlace)); built += old.length;
    if (stop(r)) break;
  }
  return built;
}

/* ---------------- 3b. background search: slowly fills in areas before anyone waits ---------------- */
const NIL = "00000000-0000-0000-0000-000000000000", areaSeen = new Map();
// Remember (roughly, to the 1.7-mile box) which areas people use, so the background search grows around them.
// Food map: which map squares Cravings has already scanned (a few thousand at most per view)
export async function coverage(s, w, n, e) {
  if (![s, w, n, e].every(Number.isFinite) || n <= s || e <= w || Math.abs(s) > 85 || Math.abs(n) > 85) fail(400, "Bad map area.");
  const a0 = Math.floor(s / LAT), a1 = Math.floor(n / LAT), b0 = Math.floor(w / LNG), b1 = Math.floor(e / LNG);
  if ((a1 - a0 + 1) * (b1 - b0 + 1) > 4000) return { cells: [], tooBig: true };
  const ids = []; for (let a = a0; a <= a1; a++) for (let b = b0; b <= b1; b++) ids.push(a + ":" + b);
  const db = await getDb(), got = await db.getCells(ids);
  return { cells: got.filter(c => c.scanned_at).map(c => { const x = cellBox(c.id); return [+x.lo[0].toFixed(4), +x.lo[1].toFixed(4), +x.hi[0].toFixed(4), +x.hi[1].toFixed(4)]; }) };
}
export async function recordArea(lat, lng, mi) {
  const id = cellId(lat, lng), k = id + ":" + mi;
  if ((areaSeen.get(k) || 0) > Date.now() - 6 * 3600e3) return;
  areaSeen.set(k, Date.now());
  const db = await getDb(), path = "sweep/areas/" + id, old = (await db.getDoc(path)) || {}, [y, x] = cellCenter(id);
  await db.setDoc(path, NIL, { lat: +y.toFixed(4), lng: +x.toFixed(4), mi: Math.max(mi, old.mi || 0), hits: (old.hits || 0) + 1, last: new Date().toISOString() });
}
export async function sweepAreas() {
  const db = await getDb(), seeds = CFG.sweepSeeds.split(";").map(t => t.split(",").map(Number)).filter(a => a.length >= 2 && a.every(Number.isFinite)).map(([lat, lng, mi]) => ({ lat, lng, mi: mi || CFG.radius, hits: 0 }));
  const used = (await db.docsLike("sweep/areas/", 300)).map(r => r.data).filter(a => a && Number.isFinite(a.lat) && Number.isFinite(a.lng));
  return used.sort((a, b) => (b.hits || 0) - (a.hits || 0)).concat(seeds);
}
export async function sweep(budgetMs = 22000) {
  const t0 = Date.now(), left = () => budgetMs - (Date.now() - t0), db = await getDb(), key = "g:sweep:" + day();
  const out = { built: 0, refreshed: 0, scanned: 0, finished: 0, cap: CFG.sweepPerDay };
  const areas = await sweepAreas();
  // 0. finish towns people actually opened (even if they closed the app halfway): search their own radius,
  //    then read the menus there. Same work (and cost) as if they'd waited; most recently opened first.
  //    Not limited by sweepPerDay (that's for towns nobody opened yet); the daily menu cap still applies.
  const opened = areas.filter(a => a.last).sort((a, b) => Date.parse(b.last) - Date.parse(a.last)).slice(0, 25);
  finish: for (const a of opened) {
    if (left() < 7000) break;
    const cells = cellsWithin(a.lat, a.lng, a.mi);
    const known = new Map((await db.getCells(cells)).map(c => [c.id, c]));
    const todo = cells.filter(c => { const k = known.get(c); return !k || !k.scanned_at; });
    for (let i = 0; i < todo.length; i += 4) {
      if (left() < 7000) break finish;
      let bad = 0;
      await Promise.all(todo.slice(i, i + 4).map(c => scanCell(c).then(() => { out.scanned++; }).catch(e => { bad++; console.error("finish scan", c, e.message); })));
      if (bad === Math.min(4, todo.length - i)) break finish;
    }
    for (let i = 0; i < cells.length && left() > 7000; i += 150) {
      const chunk = cells.slice(i, i + 150);
      while (left() > 7000) {
        const list = await db.placesToBuild(chunk, 4); if (!list.length) break;
        const r = await Promise.all(list.map(buildPlace)); out.finished += list.length;
        if (stop(r)) break finish;
      }
    }
  }
  // 1. read menus (costs a little): places people's areas found first, then anything waiting, then old menus
  const take = async () => Math.max(0, CFG.sweepPerDay - await db.count(key));
  const run = async list => { if (!list.length) return false; await db.bump(key, list.length); const r = await Promise.all(list.map(buildPlace)); return stop(r); };
  build: while (left() > 9000) {
    const n = Math.min(4, await take()); if (!n) break;
    let list = [];
    for (const a of areas.slice(0, 8)) { list = await db.placesToBuild(cellsWithin(a.lat, a.lng, a.mi), n); if (list.length) break; }
    if (!list.length) list = await db.placesToBuild(null, n);
    if (list.length) { out.built += list.length; if (await run(list)) break build; continue; }
    const old = await db.placesToRefresh(new Date(Date.now() - CFG.rebuildDays * 864e5).toISOString(), n);
    if (!old.length) break;
    out.refreshed += old.length; if (await run(old)) break;
  }
  // 2. find places (free), spreading out ring by ring: first every area's own radius (busiest areas first),
  //    then 10 more miles around each, then 10 more... out to sweepMaxMi. Inside a ring, nearest boxes first.
  //    A finished ring is only checked again once a week.
  const done = new Map((await db.docsLike("sweep/done/", 2000)).map(r => [r.path, r.data && r.data.at]));
  const radii = a => { const r = [a.mi]; for (let x = a.mi + CFG.sweepExtraMi; x < CFG.sweepMaxMi; x += CFG.sweepExtraMi) r.push(x); if (CFG.sweepMaxMi > a.mi) r.push(CFG.sweepMaxMi); return r; };
  const levels = Math.max(0, ...areas.map(a => radii(a).length));
  scan: for (let L = 0; L < levels; L++) {
    for (const a of areas) {
      if (left() < 6000) break scan;
      const rs = radii(a); if (L >= rs.length) continue;
      const R = rs[L], inner = L ? rs[L - 1] : 0, dpath = "sweep/done/" + cellId(a.lat, a.lng) + ":" + R;
      if (done.has(dpath) && Date.now() - Date.parse(done.get(dpath)) < 7 * 864e5) continue;
      const innerSet = new Set(inner ? cellsWithin(a.lat, a.lng, inner) : []);
      const cells = cellsWithin(a.lat, a.lng, R).filter(c => !innerSet.has(c));
      const known = new Map((await db.getCells(cells)).map(c => [c.id, c]));
      const todo = cells.filter(c => { const k = known.get(c); return !k || !k.scanned_at || (Date.now() - Date.parse(k.scanned_at)) / 864e5 > CFG.rescanDays; });
      if (!todo.length) { const at = new Date().toISOString(); await db.setDoc(dpath, NIL, { at }); done.set(dpath, at); continue; }
      for (let i = 0; i < todo.length; i += 4) {
        if (left() < 6000) break scan;
        let bad = 0;
        await Promise.all(todo.slice(i, i + 4).map(c => scanCell(c).then(() => { out.scanned++; }).catch(e => { bad++; console.error("sweep scan", c, e.message); })));
        if (bad === Math.min(4, todo.length - i)) break scan; // Google is refusing: stop for now
      }
    }
  }
  return out;
}

/* ---------------- 4. the catalog the game plays with ---------------- */
export async function catalog(lat, lng, mi) {
  const db = await getDb(), cells = cellsWithin(lat, lng, mi);
  const known = await db.getCells(cells), scanned = known.filter(c => c.scanned_at).length;
  const ps = (await db.placesIn(cells)).map(p => ({ ...p, d: miles(lat, lng, p.lat, p.lng) })).filter(p => p.d <= mi + 0.8);
  const ready = ps.filter(p => p.status === "ready").sort((a, b) => a.d - b.d);
  const rows = await db.dishesFor(ready.filter(p => !p.chain).map(p => p.place_id), [...new Set(ready.filter(p => p.chain).map(p => p.chain))]);
  const byPlace = new Map(), byChain = new Map();
  for (const r of rows) { const m = r.place_id ? byPlace : byChain, k = r.place_id || r.chain; if (!m.has(k)) m.set(k, []); m.get(k).push(r); }
  const places = {}, dishes = []; let total = 0;
  for (const p of ready) {
    const list = (p.chain ? byChain.get(p.chain) : byPlace.get(p.place_id)) || [];
    if (!list.length || total > 5000) continue;
    places[p.place_id] = { n: p.site_name || "", lat: p.lat, lng: p.lng, f: p.family || "", k: p.kind || "food", p: p.price_band || 0, chain: p.chain || null, fast: p.fast || (p.chain && FAST_CHAINS.has(p.chain)) ? 1 : 0 };
    for (const x of list.slice(0, 30)) { dishes.push([p.place_id, x.name, x.descr || "", x.tags, x.family, x.source === "player" ? { player: 1 } : {}]); total++; }
  }
  const pending = ps.filter(p => p.status === "new").length;
  return {
    status: scanned < cells.length ? "scanning" : pending ? "building" : "ready",
    progress: { boxes: cells.length, scanned, places: ps.filter(p => !["skip", "closed"].includes(p.status)).length, menus: ready.length, pending, nomenu: ps.filter(p => p.status === "nomenu").length },
    places, dishes
  };
}

/* ---------------- 5. live details for the final picks (never stored) ---------------- */
const PICK_FIELDS = ["id", "displayName", "shortFormattedAddress", "formattedAddress", "location", "regularOpeningHours", "currentOpeningHours",
  "utcOffsetMinutes", "priceLevel", "rating", "userRatingCount", "nationalPhoneNumber", "websiteUri", "googleMapsUri", "openingDate", "businessStatus", "reviews", "delivery", "takeout", "dineIn"];
const PRICE = { PRICE_LEVEL_FREE: 0, PRICE_LEVEL_INEXPENSIVE: 1, PRICE_LEVEL_MODERATE: 2, PRICE_LEVEL_EXPENSIVE: 3, PRICE_LEVEL_VERY_EXPENSIVE: 3 };
const hm = m => { const h = Math.floor(m / 60), mm = m % 60; return mm ? h + ":" + String(mm).padStart(2, "0") : String(h); };
export function hoursToApp(oh) {
  const h = ["", "", "", "", "", "", ""];
  if (!oh || !Array.isArray(oh.periods)) return null;
  for (const p of oh.periods) {
    if (!p.open) continue;
    if (!p.close) return Array(7).fill("0-24"); // open 24 hours
    const s = p.open.hour * 60 + (p.open.minute || 0);
    let e = p.close.hour * 60 + (p.close.minute || 0) + 1440 * (((p.close.day - p.open.day) + 7) % 7);
    if (e <= s) e += 1440;
    const seg = hm(s) + "-" + hm(e);
    h[p.open.day] = h[p.open.day] ? h[p.open.day] + "," + seg : seg;
  }
  return h;
}
export function detailsToApp(d) {
  const opened = d.openingDate ? new Date(d.openingDate.year, (d.openingDate.month || 1) - 1, d.openingDate.day || 1) : null;
  return {
    gn: d.displayName ? d.displayName.text : "", a: d.shortFormattedAddress || d.formattedAddress || "",
    lat: d.location ? d.location.latitude : null, lng: d.location ? d.location.longitude : null,
    h: hoursToApp(d.regularOpeningHours), p: d.priceLevel in PRICE ? PRICE[d.priceLevel] : 0, rt: d.rating || 0, rn: d.userRatingCount || 0,
    ph: d.nationalPhoneNumber || "", web: d.websiteUri || "", maps: d.googleMapsUri || "", closed: d.businessStatus && d.businessStatus !== "OPERATIONAL",
    isNew: !!(opened && (Date.now() - opened) / 864e5 < 120), open: d.currentOpeningHours ? !!d.currentOpeningHours.openNow : null,
    // how you can get it (same details call, no extra cost): true / false, or null when Google doesn't say
    del: typeof d.delivery === "boolean" ? d.delivery : null, take: typeof d.takeout === "boolean" ? d.takeout : null, dine: typeof d.dineIn === "boolean" ? d.dineIn : null,
    // Google reviews, shown live with credit (never stored): the app quotes the lines that mention your dish
    gr: (Array.isArray(d.reviews) ? d.reviews : []).slice(0, 5).map(r => ({
      t: String((r.originalText && r.originalText.text) || (r.text && r.text.text) || "").slice(0, 1500),
      a: String((r.authorAttribution && r.authorAttribution.displayName) || "A Google reviewer").slice(0, 60),
      u: /^https:\/\/(www\.)?google\.[a-z.]+\//.test(String(r.authorAttribution && r.authorAttribution.uri || "")) ? r.authorAttribution.uri : "",
      s: Math.max(0, Math.min(5, Math.round(+r.rating || 0))), w: String(r.relativePublishTimeDescription || "").slice(0, 40) })).filter(r => r.t)
  };
}
export async function pickDetails(user, ids, game) {
  const db = await getDb(), g = await google(), dkey = day();
  ids = [...new Set((ids || []).filter(x => typeof x === "string" && /^[A-Za-z0-9_-]{10,300}$/.test(x)))].slice(0, 8);
  if (!ids.length) fail(400, "No places to check.");
  const gk = "gm:" + user.id + ":" + String(game || "").replace(/[^a-z0-9]/gi, "").slice(0, 24);
  const calls = await db.bump(gk);
  if (calls > 6) fail(429, "That's all the lookups for this game. Start a new one.");
  const uk = "u:" + user.id + ":" + dkey;
  if (calls === 1) {
    const used = await db.count(uk);
    if (used >= CFG.free) { await db.bump(gk, -1); fail(429, "You've used your " + CFG.free + " free picks today. Come back tomorrow!"); }
  }
  const gused = await db.bump("g:details:" + dkey, ids.length);
  if (gused > CFG.maxDetails) fail(503, "Cravings is extra busy today. Try again tomorrow.");
  const out = {};
  await Promise.all(ids.map(async id => { try { const d = await g.details(id, PICK_FIELDS); if (d) out[id] = detailsToApp(d); } catch (e) { console.error("details", id, e.message); } }));
  const used = calls === 1 ? await db.bump(uk) : await db.count(uk);
  return { places: out, remaining: Math.max(0, CFG.free - used) };
}
export async function remaining(user) { const db = await getDb(); return Math.max(0, CFG.free - await db.count("u:" + user.id + ":" + day())); }

/* ---------------- 6. player ratings: community scores, wait times, trending ---------------- */
let commCache = null;
export async function community() {
  if (commCache && commCache.exp > Date.now()) return commCache.data;
  const db = await getDb(), docs = await db.voteDocs(5000), c = {};
  for (const d of docs) for (const part of [d.data && d.data.r, d.data && d.data.p]) {
    if (!part || typeof part !== "object") continue;
    for (const k in part) {
      const v = part[k], n = +(v && v.r); if (!(n >= 1 && n <= 5)) continue;
      if (!c[k]) c[k] = { sum: 0, n: 0, name: String(v.n || "").slice(0, 80), rest: String(v.rest || "").slice(0, 80), loc: String(v.loc || "").slice(0, 60), f: String(v.f || ""), why: [[0, 0, 0, 0, 0], [0, 0, 0, 0, 0], [0, 0, 0, 0], [0, 0, 0, 0]] };
      c[k].sum += n; c[k].n++;
      if (Array.isArray(v.w)) v.w.slice(0, 4).forEach((x, i) => { if (Number.isInteger(x) && x >= 0 && x < c[k].why[i].length) c[k].why[i][x]++; });
    }
  }
  commCache = { data: c, exp: Date.now() + 60e3 };
  return c;
}
export async function trending(lat, lng, mi) {
  const db = await getDb(), docs = await db.voteDocs(5000), since = Date.now() - 30 * 864e5, hits = {};
  for (const d of docs) for (const part of [d.data && d.data.r, d.data && d.data.p]) {
    if (!part || typeof part !== "object") continue;
    for (const k in part) {
      const v = part[k]; if (!(+v.r >= 4) || !(+v.at >= since)) continue;
      const m = /^B:([^:]+):/.exec(k); if (!m) continue;
      (hits[k] = hits[k] || { k, pid: m[1], name: String(v.n || "").slice(0, 80), rest: String(v.rest || "").slice(0, 80), f: String(v.f || ""), count: 0, sum: 0 });
      hits[k].count++; hits[k].sum += +v.r;
    }
  }
  const list = Object.values(hits); if (!list.length) return [];
  const loc = new Map((await db.placeCells([...new Set(list.map(x => x.pid))])).map(p => [p.place_id, p]));
  return list.filter(x => { const p = loc.get(x.pid); return p && miles(lat, lng, p.lat, p.lng) <= mi; })
    .sort((a, b) => b.count - a.count || b.sum - a.sum).slice(0, 8).map(x => ({ k: x.k, pid: x.pid, name: x.name, rest: x.rest, f: x.f, count: x.count, avg: +(x.sum / x.count).toFixed(1) }));
}

/* ---------------- player docs (taste profile, ratings) ---------------- */
export function docAllowed(path, uid) {
  return path === "data/users/" + uid + "/taste" || path === "votes/" + uid;
}

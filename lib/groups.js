// Group picks: up to 5 people answer on their own phones; Cravings finds one restaurant with a dish for each.
// Each person only shares dish scores (numbers), never their answers, never-eats or allergies.
import { randomUUID } from "node:crypto";
import { getDb } from "./db.js";
import { fail } from "./core.js";

export const GROUP_MAX = 5, GROUP_TTL = 2 * 3600e3, RESULT_KEEP = 24 * 3600e3;
const EMAIL = /^[^\s@]{1,64}@[^\s@]{1,190}\.[a-z]{2,}$/i;
const str = (v, n) => String(v == null ? "" : v).replace(/[\u0000-\u001f<>]/g, "").trim().slice(0, n);
const mail = v => str(v, 254).toLowerCase();
const okId = id => /^[a-z0-9]{16}$/.test(String(id || ""));

async function load(id) {
  if (!okId(id)) fail(404, "That group pick wasn't found.");
  const db = await getDb(), g = await db.getDoc("groups/" + id);
  if (!g) fail(404, "That group pick wasn't found.");
  return { db, g };
}
async function membersOf(db, id) { return (await db.docsLike("gmem/" + id + "/", 20)).map(r => r.data).filter(Boolean).sort((a, b) => a.at - b.at); }
const isOpen = g => Date.now() < g.expires;

export async function createGroup(u, b) {
  const db = await getDb(), a = b.area || {};
  const lat = +a.lat, lng = +a.lng; if (!(Math.abs(lat) <= 90 && Math.abs(lng) <= 180)) fail(400, "Pick a place first.");
  const meal = [0, 1, 2, 3, 4, 5].includes(+b.meal) ? +b.meal : 2;
  const how = ["dine", "take", "deliv"].includes(b.how) ? b.how : "dine";
  const me = mail(u.email), seen = new Set([me]), invited = [];
  for (const x of Array.isArray(b.invites) ? b.invites : []) {
    const e = mail(x && x.email); if (!EMAIL.test(e) || seen.has(e)) continue;
    seen.add(e); invited.push({ email: e, name: str(x.name, 24) || e.split("@")[0] });
    if (invited.length >= GROUP_MAX - 1) break;
  }
  const id = randomUUID().replace(/-/g, "").slice(0, 16), now = Date.now();
  const g = { id, token: randomUUID().replace(/-/g, ""), host: u.id, hostEmail: me, hostName: str(b.name, 24) || "A friend", kind: b.kind === "duo" ? "duo" : "group",
    meal, how, area: { lat: +lat.toFixed(4), lng: +lng.toFixed(4), mi: Math.min(25, Math.max(2, +a.mi || 10)), label: str(a.label, 60) || "nearby" },
    created: now, expires: now + GROUP_TTL, invited };
  await db.setDoc("groups/" + id, u.id, g);
  await db.setDoc("gmem/" + id + "/" + u.id, u.id, { uid: u.id, email: me, name: g.hostName, at: now, scores: null });
  for (const m of invited) await db.setDoc("ginv/" + m.email + "/" + id, u.id, { id, from: g.hostName, meal, label: g.area.label, expires: g.expires, kind: g.kind });
  return { id, token: g.token, expires: g.expires };
}

// What a member (or someone holding the link) may see. Scores only for members, and only numbers.
export async function viewGroup(u, id, token, withScores) {
  const { db, g } = await load(id), mem = await membersOf(db, id), me = mail(u.email);
  const mine = mem.find(m => m.uid === u.id), invitedMe = g.invited.find(x => x.email === me);
  if (!mine && !invitedMe && token !== g.token) fail(403, "This group pick is for invited friends.");
  const res = await db.getDoc("gres/" + id);
  if (!isOpen(g) && !res && Date.now() > g.expires + RESULT_KEEP) fail(410, "That group pick expired.");
  const joinedEmails = new Set(mem.map(m => m.email));
  const people = mem.map(m => ({ name: m.name, done: !!m.scores, you: m.uid === u.id, host: m.uid === g.host, joined: true }))
    // a 2-person pick is complete once your person joins, whatever email they used (e.g. from a texted link)
    .concat(g.kind === "duo" && mem.length >= 2 ? [] : g.invited.filter(x => !joinedEmails.has(x.email)).map(x => ({ name: x.name, done: false, you: x.email === me, joined: false })));
  const out = { id, kind: g.kind, hostName: g.hostName, hostEmail: mine ? g.hostEmail : undefined, meal: g.meal, how: g.how || "dine", area: g.area, expires: g.expires,
    open: isOpen(g), isHost: g.host === u.id, member: !!mine, invited: !!invitedMe, full: mem.length >= (g.kind === "duo" ? 2 : GROUP_MAX), people, result: res || null };
  if (withScores && mine) out.scores = mem.filter(m => m.scores).map(m => ({ name: m.name, you: m.uid === u.id, items: m.scores }));
  if (mine && g.host === u.id) out.token = g.token;
  return out;
}

export async function joinGroup(u, id, token, name) {
  const { db, g } = await load(id), mem = await membersOf(db, id), me = mail(u.email);
  if (mem.find(m => m.uid === u.id)) return { ok: true };
  if (!isOpen(g)) fail(410, "That group pick already closed.");
  const inv = g.invited.find(x => x.email === me);
  if (!inv && token !== g.token) fail(403, "This group pick is for invited friends.");
  if (mem.length >= (g.kind === "duo" ? 2 : GROUP_MAX)) fail(409, g.kind === "duo" ? "This pick is just for two, and they're both in." : "This group is full (" + GROUP_MAX + " people max).");
  await db.setDoc("gmem/" + id + "/" + u.id, u.id, { uid: u.id, email: me, name: str(name, 24) || (inv && inv.name) || me.split("@")[0], at: Date.now(), scores: null });
  return { ok: true };
}

// One person's finished game: their best dishes nearby as [key, placeId, dish name, score, match %].
export async function submitScores(u, id, items) {
  const { db, g } = await load(id), cur = await db.getDoc("gmem/" + id + "/" + u.id);
  if (!cur) fail(403, "Join the group first.");
  if (await db.getDoc("gres/" + id)) return { ok: true, late: true };
  if (!Array.isArray(items)) fail(400, "Missing answers.");
  const clean = [];
  for (const x of items.slice(0, 300)) {
    if (!Array.isArray(x)) continue;
    const key = str(x[0], 160), rid = str(x[1], 300), name = str(x[2], 80), s = +x[3], pct = Math.round(+x[4]);
    if (!key || !/^[A-Za-z0-9_-]{6,300}$/.test(rid) || !name || !Number.isFinite(s) || !(pct >= 0 && pct <= 100)) continue;
    clean.push([key, rid, name, Math.round(s * 1000) / 1000, pct]);
  }
  await db.setDoc("gmem/" + id + "/" + u.id, cur.uid, { ...cur, scores: clean, doneAt: Date.now() });
  return { ok: true };
}

export async function saveResult(u, id, r) {
  const { db } = await load(id);
  if (!(await db.getDoc("gmem/" + id + "/" + u.id))) fail(403, "Join the group first.");
  const have = await db.getDoc("gres/" + id); if (have) return have;
  if (!r || typeof r !== "object") fail(400, "Missing result.");
  const res = { rid: str(r.rid, 300), rest: str(r.rest, 80), addr: str(r.addr, 120), status: str(r.status, 60), at: Date.now(),
    dishes: (Array.isArray(r.dishes) ? r.dishes : []).slice(0, GROUP_MAX).map(d => ({ who: str(d.who, 24), key: str(d.key, 160), name: str(d.name, 80), pct: Math.max(0, Math.min(100, Math.round(+d.pct || 0))) })),
    alts: (Array.isArray(r.alts) ? r.alts : []).slice(0, 3).map(a => ({ rid: str(a.rid, 300), rest: str(a.rest, 80) })) };
  if (!/^[A-Za-z0-9_-]{6,300}$/.test(res.rid) || !res.dishes.length) fail(400, "Missing result.");
  await db.setDoc("gres/" + id, u.id, res);
  return res;
}

// Invites waiting on my home screen.
export async function myInvites(u) {
  const db = await getDb(), me = mail(u.email), out = [];
  for (const r of await db.docsLike("ginv/" + me + "/", 20)) {
    const v = r.data; if (!v || !okId(v.id) || r.path !== "ginv/" + me + "/" + v.id || Date.now() > v.expires) continue;
    const mineM = await db.getDoc("gmem/" + v.id + "/" + u.id);
    if (mineM && mineM.scores) continue;
    if (await db.getDoc("gres/" + v.id)) continue;
    out.push({ id: v.id, from: v.from, meal: v.meal, label: v.label, expires: v.expires, kind: v.kind, joined: !!mineM });
  }
  return out;
}

// Group picks bill the host's free picks, not the guests'.
export async function billFor(u, id) {
  const { db, g } = await load(id);
  if (!(await db.getDoc("gmem/" + id + "/" + u.id))) fail(403, "Join the group first.");
  return { id: g.host, email: g.hostEmail };
}

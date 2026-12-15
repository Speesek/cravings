// Food friends: both people have to say yes. Friends see each other's level, streak, badges and
// favorite dishes (4-5 stars). Taste match is worked out here from both taste profiles and only the
// percentage (plus the foods you both love) goes back: game answers, never-eats and allergies are never shared.
import { getDb } from "./db.js";
import { fail } from "./core.js";

const EMAIL = /^[^\s@]{1,64}@[^\s@]{1,190}\.[a-z]{2,}$/i;
const UID = /^[A-Za-z0-9-]{8,64}$/;
const str = (v, n) => String(v == null ? "" : v).replace(/[\u0000-\u001f<>]/g, "").trim().slice(0, n);
const mail = v => str(v, 254).toLowerCase();
const num = (v, lo, hi) => { const n = +v; return Number.isFinite(n) ? Math.max(lo, Math.min(hi, n)) : 0; };
const FR_MAX = 100, REQ_MAX = 50;
const BADGE_IDS = new Set(["first", "roll3", "roll7", "critic", "spice", "taco", "wing", "sushi", "sweet", "bean", "explore", "squad"]);
const live = d => d && !d.gone;

// "_" is a wildcard in LIKE, so keep only exact prefix matches (an email with "_" must never see someone else's requests)
async function under(db, prefix, n) { return (await db.docsLike(prefix, n * 2)).filter(r => r.path.startsWith(prefix) && !r.path.slice(prefix.length).includes("/")).map(r => r.data).filter(live).slice(0, n); }
const myFriends = (db, uid) => under(db, "fr/" + uid + "/", FR_MAX);
const incoming = (db, email) => under(db, "freq/" + email + "/", REQ_MAX);
const outgoing = (db, uid) => under(db, "fout/" + uid + "/", REQ_MAX);

// Your public card. Only friends can read it, and the taste numbers (tv) never leave the server.
export async function savePub(u, p) {
  p = p || {};
  const badges = (Array.isArray(p.badges) ? p.badges : []).map(b => String(b)).filter(b => BADGE_IDS.has(b)).slice(0, 30);
  const ll = v => Array.isArray(v) && v.length === 2 && Math.abs(+v[0]) <= 85 && Math.abs(+v[1]) <= 180 && (+v[0] || +v[1]) ? [Math.round(+v[0] * 1e5) / 1e5, Math.round(+v[1] * 1e5) / 1e5] : null;
  const favs = (Array.isArray(p.favs) ? p.favs : []).slice(0, 8).map(f => ({ n: str(f && f.n, 60), rest: str(f && f.rest, 60), r: num(f && f.r, 1, 5), f: str(f && f.f, 20), ll: ll(f && f.ll) })).filter(f => f.n && f.r >= 4);
  const tv = {};
  for (const [k, v] of Object.entries(p.tv && typeof p.tv === "object" ? p.tv : {}).slice(0, 80)) if (/^(f:)?[a-z]{2,20}$/.test(k) && Number.isFinite(+v) && +v) tv[k] = Math.round(num(v, -4, 4) * 100) / 100;
  const pub = { uid: u.id, email: mail(u.email), name: str(p.name, 24) || mail(u.email).split("@")[0], lv: num(p.lv, 0, 9), lvn: str(p.lvn, 24), icon: str(p.icon, 8),
    xp: num(p.xp, 0, 1e6), st: num(p.st, 0, 9999), best: num(p.best, 0, 9999), badges, favs, games: num(p.games, 0, 1e6), tv, at: Date.now() };
  const db = await getDb(), old = await db.getDoc("pub/" + u.id);
  pub.av = (old && +old.av) || 0; // photo version is set by the photo checker, never by the phone
  await db.setDoc("pub/" + u.id, u.id, pub);
  return { ok: true };
}

function match(a, b) {
  const A = (a && a.tv) || {}, B = (b && b.tv) || {};
  const nzA = Object.keys(A).filter(k => A[k]), nzB = Object.keys(B).filter(k => B[k]);
  if (nzA.length < 3 || nzB.length < 3) return { pct: null, both: [] };
  let dot = 0, na = 0, nb = 0;
  for (const k of new Set([...nzA, ...nzB])) { const x = +A[k] || 0, y = +B[k] || 0; dot += x * y; na += x * x; nb += y * y; }
  const cos = na && nb ? dot / Math.sqrt(na * nb) : 0;
  const both = nzA.filter(k => A[k] >= 0.5 && (+B[k] || 0) >= 0.5).sort((k, j) => (B[j] + A[j]) - (B[k] + A[k])).slice(0, 5);
  return { pct: Math.round(((cos + 1) / 2) * 100), both };
}
const card = (fr, pub, mine) => {
  const m = match(mine, pub);
  return { uid: fr.uid, name: (pub && pub.name) || fr.name, email: fr.email, lv: pub ? pub.lv : 0, lvn: pub ? pub.lvn : "", icon: pub ? pub.icon : "🥨",
    st: pub ? pub.st : 0, nb: pub ? pub.badges.length : 0, av: pub ? +pub.av || 0 : 0, match: m.pct };
};

export async function listFriends(u) {
  const db = await getDb(), me = mail(u.email);
  const [frs, inc, out, mine] = await Promise.all([myFriends(db, u.id), incoming(db, me), outgoing(db, u.id), db.getDoc("pub/" + u.id)]);
  const friends = [];
  for (const f of frs.slice(0, 50)) friends.push(card(f, await db.getDoc("pub/" + f.uid), mine));
  friends.sort((a, b) => (b.match || 0) - (a.match || 0) || a.name.localeCompare(b.name));
  return { friends, inc: inc.map(r => ({ uid: r.from, name: r.name, email: r.email })), out: out.map(r => ({ email: r.email, name: r.name })) };
}

// Food map: your friends' favorite spots (only the 4-5 star dishes they already share with you)
export async function friendMap(u) {
  const db = await getDb(), frs = await myFriends(db, u.id), out = [];
  for (const f of frs.slice(0, 50)) { const pub = await db.getDoc("pub/" + f.uid); if (!pub) continue;
    for (const x of pub.favs || []) if (x.ll) out.push({ who: pub.name || f.name, n: x.n, rest: x.rest, r: x.r, ll: x.ll }); }
  return { spots: out };
}
export async function viewFriend(u, uid) {
  if (!UID.test(String(uid || ""))) fail(404, "That friend wasn't found.");
  const db = await getDb(), fr = await db.getDoc("fr/" + u.id + "/" + uid);
  if (!live(fr)) fail(403, "You can only see profiles of food friends.");
  const [pub, mine] = await Promise.all([db.getDoc("pub/" + uid), db.getDoc("pub/" + u.id)]);
  const m = match(mine, pub);
  if (!pub) return { uid, name: fr.name, email: fr.email, empty: true, match: null, both: [] };
  return { uid, av: +pub.av || 0, name: pub.name, email: fr.email, lv: pub.lv, lvn: pub.lvn, icon: pub.icon, xp: pub.xp, st: pub.st, best: pub.best, badges: pub.badges, favs: pub.favs, games: pub.games, match: m.pct, both: m.both };
}

async function befriend(db, a, b) {
  const now = Date.now();
  await db.setDoc("fr/" + a.uid + "/" + b.uid, a.uid, { uid: b.uid, email: b.email, name: b.name, at: now });
  await db.setDoc("fr/" + b.uid + "/" + a.uid, b.uid, { uid: a.uid, email: a.email, name: a.name, at: now });
}

export async function requestFriend(u, email, name, myName) {
  const db = await getDb(), me = mail(u.email), to = mail(email);
  if (!EMAIL.test(to)) fail(400, "That email doesn't look right.");
  if (to === me) fail(400, "That's you! Add a friend's email.");
  const frs = await myFriends(db, u.id);
  if (frs.some(f => f.email === to)) return { ok: true, already: true };
  if (frs.length >= FR_MAX) fail(400, "That's the most friends Cravings can keep.");
  const meCard = { uid: u.id, email: me, name: str(myName, 24) || me.split("@")[0] };
  // they already asked you: that's a yes from both
  const theirs = (await incoming(db, me)).find(r => r.email === to);
  if (theirs) {
    await befriend(db, meCard, { uid: theirs.from, email: to, name: theirs.name });
    await db.setDoc("freq/" + me + "/" + theirs.from, theirs.from, { gone: 1 });
    await db.setDoc("fout/" + theirs.from + "/" + me, theirs.from, { gone: 1 });
    return { ok: true, friends: true };
  }
  if ((await outgoing(db, u.id)).length >= REQ_MAX) fail(400, "You have a lot of requests waiting. Give them time to answer.");
  const now = Date.now();
  await db.setDoc("freq/" + to + "/" + u.id, u.id, { from: u.id, email: me, name: meCard.name, at: now });
  await db.setDoc("fout/" + u.id + "/" + to, u.id, { email: to, name: str(name, 24) || to.split("@")[0], at: now });
  return { ok: true, sent: true };
}

export async function answerRequest(u, uid, yes, myName) {
  if (!UID.test(String(uid || ""))) fail(404, "That request wasn't found.");
  const db = await getDb(), me = mail(u.email), r = await db.getDoc("freq/" + me + "/" + uid);
  if (!live(r)) fail(404, "That request wasn't found.");
  if (yes) await befriend(db, { uid: u.id, email: me, name: str(myName, 24) || me.split("@")[0] }, { uid, email: r.email, name: r.name });
  await db.setDoc("freq/" + me + "/" + uid, uid, { gone: 1 });
  await db.setDoc("fout/" + uid + "/" + me, uid, { gone: 1 });
  return { ok: true, friends: !!yes };
}

export async function removeFriend(u, uid) {
  if (!UID.test(String(uid || ""))) fail(404, "That friend wasn't found.");
  const db = await getDb();
  await db.setDoc("fr/" + u.id + "/" + uid, u.id, { gone: 1 });
  await db.setDoc("fr/" + uid + "/" + u.id, uid, { gone: 1 });
  return { ok: true };
}

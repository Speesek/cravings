// Food photo feed, friends only. Each post is a small photo (shrunk on the phone, checked automatically
// before it's saved) plus the dish, the place and a short caption. Only you and your accepted food
// friends can see your posts. Photos live in their own rows so the feed list stays small.
import { getDb } from "./db.js";
import { claude } from "./providers.js";
import { fail } from "./core.js";

const PER_DAY = 10, FEED_MAX = 40, PER_PERSON = 15, UID = /^[A-Za-z0-9-]{8,64}$/, PID = /^[a-z0-9]{6,24}$/;
const day = () => new Date().toISOString().slice(0, 10);
let lastAt = 0; // keeps posts made in the same millisecond in order
const live = d => d && !d.gone;
const str = (v, n) => String(v == null ? "" : v).replace(/[\u0000-\u001f<>]/g, " ").replace(/\s+/g, " ").trim().slice(0, n);
const ll = v => Array.isArray(v) && v.length === 2 && Math.abs(+v[0]) <= 85 && Math.abs(+v[1]) <= 180 && (+v[0] || +v[1]) ? [Math.round(+v[0] * 1e5) / 1e5, Math.round(+v[1] * 1e5) / 1e5] : null;

const CHECK = `You check food photos posted to Cravings, a food app used by adults and teens. Reply with JSON only: {"ok":true} or {"ok":false,"why":"short, kind reason"}.
Not OK: nudity, sexual or suggestive content, graphic violence or gore, weapons, hate symbols, drugs or drug use, rude gestures, slurs or offensive text, a photo of an ID, card, receipt with card numbers or other personal document.
OK: food, drinks, restaurants, kitchens, people eating, pets, places.`;

async function canSee(db, viewer, owner) { return viewer === owner || live(await db.getDoc("fr/" + viewer + "/" + owner)); }
async function checkPhoto(b64) {
  let v = null;
  try {
    const out = await (await claude()).read(CHECK, [{ type: "image", source: { type: "base64", media_type: "image/jpeg", data: b64 } }, { type: "text", text: "Check this food photo." }], 120);
    const s = String(out || ""), a = s.indexOf("{"), z = s.lastIndexOf("}");
    v = a >= 0 && z > a ? JSON.parse(s.slice(a, z + 1)) : null;
  } catch (e) { console.error("post check", e.message); }
  return v && typeof v.ok === "boolean" ? v : null;
}

export async function createPost(u, b) {
  const m = /^data:image\/jpeg;base64,([A-Za-z0-9+/]+={0,2})$/.exec(String(b.img || ""));
  if (!m) fail(400, "Add a photo of your food.");
  const buf = Buffer.from(m[1], "base64");
  if (buf.length < 600 || buf.length > 160000 || buf[0] !== 0xff || buf[1] !== 0xd8) fail(400, "That photo didn't come through. Try a different one.");
  const dish = str(b.dish, 60);
  if (dish.length < 2) fail(400, "What's the dish? Add its name.");
  const db = await getDb(), k = "pst:" + u.id + ":" + day(), n = await db.bump(k);
  if (n > PER_DAY) { await db.bump(k, -1); fail(429, "That's " + PER_DAY + " posts today. Save some for tomorrow!"); }
  const v = await checkPhoto(m[1]);
  if (!v) { await db.bump(k, -1); fail(503, "I couldn't check your photo right now. Try again in a little while."); }
  if (!v.ok) fail(400, "That photo can't be posted" + (v.why ? ": " + str(v.why, 120) : ".") + " Try another one.");
  const at = lastAt = Math.max(Date.now(), lastAt + 1), pid = Math.max(0, 4e12 - at).toString(36).padStart(9, "0") + Math.random().toString(36).slice(2, 6);
  const post = { pid, uid: u.id, dish, rest: str(b.rest, 60), cap: str(b.cap, 140), r: [1, 2, 3, 4, 5].includes(+b.r) ? +b.r : 0, f: str(b.f, 20).toLowerCase(),
    tags: (Array.isArray(b.tags) ? b.tags : []).map(t => str(t, 20).toLowerCase()).filter(t => /^[a-z]{2,20}$/.test(t)).slice(0, 8), ll: ll(b.ll), at, likes: [] };
  await db.setDoc("pimg/" + u.id + "/" + pid, u.id, { img: String(b.img) });
  await db.setDoc("post/" + u.id + "/" + pid, u.id, post);
  return { ok: true, pid };
}

async function under(db, prefix, n) { return (await db.docsLike(prefix, n * 2)).filter(r => r.path.startsWith(prefix) && !r.path.slice(prefix.length).includes("/")).map(r => r.data).filter(live); }

export async function feed(u) {
  const db = await getDb();
  const frs = await under(db, "fr/" + u.id + "/", 100);
  const people = [{ uid: u.id }].concat(frs.slice(0, 50).map(f => ({ uid: f.uid, name: f.name })));
  const lists = await Promise.all(people.map(async p => {
    const [posts, pub] = await Promise.all([under(db, "post/" + p.uid + "/", PER_PERSON), db.getDoc("pub/" + p.uid)]);
    const who = (pub && pub.name) || p.name || "You", av = (pub && +pub.av) || 0;
    return posts.map(x => ({ pid: x.pid, uid: x.uid, who, av, mine: x.uid === u.id, dish: x.dish, rest: x.rest, cap: x.cap, r: x.r, f: x.f, tags: x.tags || [], ll: x.ll, at: x.at,
      yums: (x.likes || []).length, yummed: (x.likes || []).includes(u.id) }));
  }));
  return { posts: lists.flat().sort((a, b) => b.at - a.at).slice(0, FEED_MAX) };
}

export async function postImage(u, owner, pid) {
  owner = String(owner || ""); pid = String(pid || "");
  if (!UID.test(owner) || !PID.test(pid)) fail(404, "No photo.");
  const db = await getDb();
  if (!(await canSee(db, u.id, owner))) fail(403, "Only food friends can see this photo.");
  const meta = await db.getDoc("post/" + owner + "/" + pid), d = await db.getDoc("pimg/" + owner + "/" + pid);
  if (!live(meta) || !live(d)) fail(404, "That post was removed.");
  return { img: d.img };
}

export async function yum(u, owner, pid, on) {
  owner = String(owner || ""); pid = String(pid || "");
  if (!UID.test(owner) || !PID.test(pid)) fail(404, "That post wasn't found.");
  const db = await getDb();
  if (!(await canSee(db, u.id, owner))) fail(403, "Only food friends can do that.");
  const path = "post/" + owner + "/" + pid, p = await db.getDoc(path);
  if (!live(p)) fail(404, "That post was removed.");
  const likes = new Set(p.likes || []); if (on) likes.add(u.id); else likes.delete(u.id);
  p.likes = [...likes].slice(0, 500); await db.setDoc(path, owner, p);
  return { ok: true, yums: p.likes.length, yummed: likes.has(u.id) };
}

export async function deletePost(u, pid) {
  pid = String(pid || ""); if (!PID.test(pid)) fail(404, "That post wasn't found.");
  const db = await getDb();
  await db.setDoc("post/" + u.id + "/" + pid, u.id, { gone: 1 });
  await db.setDoc("pimg/" + u.id + "/" + pid, u.id, { gone: 1 });
  return { ok: true };
}

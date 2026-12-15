// Profile photos. The phone shrinks the photo to a small square JPEG before upload. Every photo is
// checked automatically before it's saved, and only you and your accepted food friends can see it.
import { getDb } from "./db.js";
import { claude } from "./providers.js";
import { fail } from "./core.js";

const PER_DAY = 5, UID = /^[A-Za-z0-9-]{8,64}$/;
const day = () => new Date().toISOString().slice(0, 10);
const live = d => d && !d.gone;

const CHECK = `You check profile pictures for Cravings, a food app used by adults and teens. Reply with JSON only: {"ok":true} or {"ok":false,"why":"short, kind reason"}.
Not OK: nudity, sexual or suggestive content, graphic violence or gore, weapons aimed at the viewer, hate symbols, drugs or drug use, rude gestures, slurs or offensive text, or a photo of an ID, card or document.
OK: faces, selfies, groups, pets, food, places, cartoons, logos, art.`;

export async function saveAvatar(u, img) {
  const db = await getDb();
  if (img == null) { // remove
    await db.setDoc("av/" + u.id, u.id, { gone: 1 });
    const pub = await db.getDoc("pub/" + u.id); if (pub) await db.setDoc("pub/" + u.id, u.id, Object.assign(pub, { av: 0 }));
    return { ok: true, removed: true };
  }
  const m = /^data:image\/jpeg;base64,([A-Za-z0-9+/]+={0,2})$/.exec(String(img));
  if (!m) fail(400, "That photo didn't come through. Try a different one.");
  const buf = Buffer.from(m[1], "base64");
  if (buf.length < 600 || buf.length > 200000 || buf[0] !== 0xff || buf[1] !== 0xd8) fail(400, "That photo didn't come through. Try a different one.");
  const k = "av:" + u.id + ":" + day(), n = await db.bump(k);
  if (n > PER_DAY) { await db.bump(k, -1); fail(429, "That's enough photo changes for today. Try again tomorrow."); }
  let v = null;
  try {
    const out = await (await claude()).read(CHECK, [{ type: "image", source: { type: "base64", media_type: "image/jpeg", data: m[1] } }, { type: "text", text: "Check this profile picture." }], 120);
    const s = String(out || ""), a = s.indexOf("{"), b = s.lastIndexOf("}");
    v = a >= 0 && b > a ? JSON.parse(s.slice(a, b + 1)) : null;
  } catch (e) { console.error("avatar check", e.message); }
  if (!v || typeof v.ok !== "boolean") { await db.bump(k, -1); fail(503, "I couldn't check your photo right now. Try again in a little while."); }
  if (!v.ok) fail(400, "That photo can't be used" + (v.why ? ": " + String(v.why).replace(/[<>]/g, "").slice(0, 120) : ".") + " Try another one.");
  const ver = Date.now();
  await db.setDoc("av/" + u.id, u.id, { img: String(img), v: ver });
  const pub = await db.getDoc("pub/" + u.id); if (pub) await db.setDoc("pub/" + u.id, u.id, Object.assign(pub, { av: ver }));
  return { ok: true, v: ver };
}

export async function getAvatar(u, uid) {
  uid = String(uid || "");
  if (uid === "me") uid = u.id;
  if (!UID.test(uid)) fail(404, "No photo.");
  const db = await getDb();
  if (uid !== u.id && !live(await db.getDoc("fr/" + u.id + "/" + uid))) fail(403, "Only food friends can see this photo.");
  const d = await db.getDoc("av/" + uid);
  return live(d) && d.img ? { img: d.img, v: d.v } : { img: null, v: 0 };
}

// First visit: start loading the visitor's rough area (the city their internet connection is in) before they search,
// so it's ready when they tap Read my mind. Nothing is tied to the person; the area is remembered like any other
// opened town, so the background search finishes it (menus included).
import { handler, send, work, recordArea, CFG, query } from "../lib/core.js";
export default handler(async (req, res) => {
  const h = req.headers, q = query(req), mock = process.env.MOCK === "1";
  const lat = +(mock && q.lat ? q.lat : h["x-vercel-ip-latitude"]), lng = +(mock && q.lng ? q.lng : h["x-vercel-ip-longitude"]);
  const country = mock && q.lat ? "US" : String(h["x-vercel-ip-country"] || "");
  if (country !== "US" || !Number.isFinite(lat) || !Number.isFinite(lng) || (lat === 0 && lng === 0)) return send(res, 200, { ok: false });
  let city = ""; try { city = decodeURIComponent(String(h["x-vercel-ip-city"] || (mock ? q.city || "" : ""))); } catch (e) {}
  const st = String(h["x-vercel-ip-country-region"] || (mock ? q.st || "" : "")).replace(/[^A-Z]/g, "").slice(0, 2);
  const label = city ? (city + (st ? ", " + st : "")).slice(0, 60) : "";
  await recordArea(lat, lng, CFG.radius);
  try { await work(lat, lng, CFG.radius, 6000); } catch (e) { console.error("warm", e.message); }
  send(res, 200, { ok: true, label });
});

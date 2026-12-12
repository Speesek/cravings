// Everything nearby: scans the area (free), reads menus (once), returns the dish catalog.
import { handler, send, requireUser, query, fail, work, catalog, CFG, remaining, recordArea } from "../lib/core.js";
export default handler(async (req, res) => {
  const u = await requireUser(req), q = query(req);
  const lat = +q.lat, lng = +q.lng, mi = Math.min(25, Math.max(2, +q.mi || CFG.radius));
  if (!(Math.abs(lat) <= 90 && Math.abs(lng) <= 180)) fail(400, "Missing location.");
  recordArea(lat, lng, mi).catch(e => console.error("area", e.message));
  let cat = await catalog(lat, lng, mi);
  if (cat.status !== "ready") { await work(lat, lng, mi, q.fast ? 3000 : 8000); cat = await catalog(lat, lng, mi); }
  send(res, 200, { ...cat, remaining: await remaining(u), radius: mi });
});

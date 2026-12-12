import { handler, send, requireUser, query, trending, CFG } from "../lib/core.js";
export default handler(async (req, res) => {
  await requireUser(req);
  const q = query(req), lat = +q.lat, lng = +q.lng;
  send(res, 200, { items: Number.isFinite(lat) && Number.isFinite(lng) ? await trending(lat, lng, Math.min(25, +q.mi || CFG.radius)) : [] });
});

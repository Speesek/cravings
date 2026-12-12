import { handler, send, requireUser, remaining, CFG } from "../lib/core.js";
export default handler(async (req, res) => {
  const u = await requireUser(req);
  send(res, 200, { id: u.id, email: u.email, remaining: await remaining(u), free: CFG.free });
});

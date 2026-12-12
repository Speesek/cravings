import { handler, send, requireUser, remaining, CFG, dbWhy } from "../lib/core.js";
export default handler(async (req, res) => {
  const u = await requireUser(req);
  let left = null, dbProblem = false;
  try { left = await remaining(u); } catch (e) { console.error("me: database", e.message); dbProblem = dbWhy(e) || "database error. Try again in a minute."; }
  send(res, 200, { id: u.id, email: u.email, remaining: left, free: CFG.free, dbProblem });
});

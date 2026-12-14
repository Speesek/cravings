// Group picks ("Me + my person" and "Me + friends"): create, join, answer, result, my invites.
import { handler, send, requireUser, body, query, fail } from "../lib/core.js";
import { createGroup, viewGroup, joinGroup, submitScores, saveResult, myInvites } from "../lib/groups.js";
export default handler(async (req, res) => {
  const u = await requireUser(req);
  if (req.method === "GET") {
    const q = query(req);
    if (q.mine) return send(res, 200, { invites: await myInvites(u) });
    return send(res, 200, await viewGroup(u, String(q.id || ""), String(q.t || ""), !!q.scores));
  }
  if (req.method !== "POST") fail(405, "Use GET or POST.");
  const b = await body(req), a = String(b.action || "");
  if (a === "create") return send(res, 200, await createGroup(u, b));
  if (a === "join") return send(res, 200, await joinGroup(u, String(b.id || ""), String(b.t || ""), b.name));
  if (a === "answers") return send(res, 200, await submitScores(u, String(b.id || ""), b.items));
  if (a === "result") return send(res, 200, await saveResult(u, String(b.id || ""), b.result));
  fail(400, "Unknown action.");
});

// Group picks ("Me + my person" and "Me + friends"): create, join, answer, result, my invites.
import { handler, send, requireUser, body, query, fail } from "../lib/core.js";
import { createGroup, viewGroup, joinGroup, submitScores, saveResult, myInvites } from "../lib/groups.js";
import { savePub, listFriends, viewFriend, requestFriend, answerRequest, removeFriend } from "../lib/friends.js";
// (food friends share this endpoint: the free Vercel plan allows 12 server functions)
export default handler(async (req, res) => {
  const u = await requireUser(req);
  if (req.method === "GET") {
    const q = query(req);
    if (q.mine) return send(res, 200, { invites: await myInvites(u) });
    if (q.friends) return send(res, 200, await listFriends(u));
    if (q.friend) return send(res, 200, await viewFriend(u, String(q.friend)));
    return send(res, 200, await viewGroup(u, String(q.id || ""), String(q.t || ""), !!q.scores));
  }
  if (req.method !== "POST") fail(405, "Use GET or POST.");
  const b = await body(req), a = String(b.action || "");
  if (a === "create") return send(res, 200, await createGroup(u, b));
  if (a === "join") return send(res, 200, await joinGroup(u, String(b.id || ""), String(b.t || ""), b.name));
  if (a === "answers") return send(res, 200, await submitScores(u, String(b.id || ""), b.items));
  if (a === "result") return send(res, 200, await saveResult(u, String(b.id || ""), b.result));
  if (a === "fpub") return send(res, 200, await savePub(u, b.pub));
  if (a === "freq") return send(res, 200, await requestFriend(u, b.email, b.name, b.me));
  if (a === "fyes" || a === "fno") return send(res, 200, await answerRequest(u, String(b.uid || ""), a === "fyes", b.me));
  if (a === "fdel") return send(res, 200, await removeFriend(u, String(b.uid || "")));
  fail(400, "Unknown action.");
});

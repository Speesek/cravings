// Group picks ("Me + my person" and "Me + friends"): create, join, answer, result, my invites.
import { handler, send, requireUser, body, query, fail } from "../lib/core.js";
import { createGroup, viewGroup, joinGroup, submitScores, saveResult, myInvites } from "../lib/groups.js";
import { savePub, listFriends, viewFriend, requestFriend, answerRequest, removeFriend, friendMap } from "../lib/friends.js";
import { writeRecipe, recipesLeft } from "../lib/recipes.js";
import { saveAvatar, getAvatar } from "../lib/avatars.js";
import { createPost, feed, postImage, yum, deletePost } from "../lib/posts.js";
// (food friends, recipes, photos and the feed share this endpoint: the free Vercel plan allows 12 server functions)
export default handler(async (req, res) => {
  const u = await requireUser(req);
  if (req.method === "GET") {
    const q = query(req);
    if (q.mine) return send(res, 200, { invites: await myInvites(u) });
    if (q.friends) return send(res, 200, await listFriends(u));
    if (q.recipes) return send(res, 200, { left: await recipesLeft(u) });
    if (q.av) return send(res, 200, await getAvatar(u, q.av));
    if (q.fmap) return send(res, 200, await friendMap(u));
    if (q.feed) return send(res, 200, await feed(u));
    if (q.pimg) return send(res, 200, await postImage(u, q.o, q.pimg));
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
  if (a === "recipe") return send(res, 200, await writeRecipe(u, b));
  if (a === "avatar") return send(res, 200, await saveAvatar(u, b.img == null ? null : b.img));
  if (a === "post") return send(res, 200, await createPost(u, b));
  if (a === "yum") return send(res, 200, await yum(u, b.o, b.pid, !!b.on));
  if (a === "unpost") return send(res, 200, await deletePost(u, b.pid));
  if (a === "freq") return send(res, 200, await requestFriend(u, b.email, b.name, b.me));
  if (a === "fyes" || a === "fno") return send(res, 200, await answerRequest(u, String(b.uid || ""), a === "fyes", b.me));
  if (a === "fdel") return send(res, 200, await removeFriend(u, String(b.uid || "")));
  fail(400, "Unknown action.");
});

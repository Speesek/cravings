// Recipe search, profile photos and the food map, server side: node tests/extras.api.test.js
import assert from "node:assert/strict";
process.env.MOCK = "1"; process.env.DB_FILE = ":memory:";
const P = await import("../lib/posts.js"), R = await import("../lib/recipes.js"), A = await import("../lib/avatars.js"), F = await import("../lib/friends.js"), C = await import("../lib/core.js");
const U = (n, e) => ({ id: "00000000-0000-4000-8000-00000000010" + n, email: e });
const me = U(1, "cook@example.com"), pal = U(2, "pal@example.com"), stranger = U(3, "nope@example.com");
let ok = 0; const t = async (n, fn) => { await fn(); ok++; console.log("  ✓ " + n); };
const code = async p => { try { await p; return 200; } catch (e) { return e.status || 500; } };
// a real (tiny) JPEG: FF D8 header + padding so it passes the size check
const jpeg = "data:image/jpeg;base64," + Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(3000, 7)]).toString("base64");

await t("type a dish → a recipe with ingredients and steps", async () => {
  const r = await R.writeRecipe(me, { mode: "dish", q: "chicken alfredo", prefs: { never: [], allergies: [], heat: 2 } });
  assert.equal(r.recipe.name, "Chicken Alfredo"); assert.ok(r.recipe.ing.length && r.recipe.st.length); assert.equal(r.left, 9);
});
await t("what's in my fridge → uses what you have, lists what you may need", async () => {
  const r = await R.writeRecipe(me, { mode: "fridge", q: "chicken, rice, broccoli" });
  assert.deepEqual(r.recipe.uses, ["chicken", "rice", "broccoli"]); assert.deepEqual(r.recipe.extra, ["Rice"]); assert.equal(r.recipe.mode, "fridge");
});
await t("allergies go to the recipe writer, which swaps them out and says so", async () => {
  const r = await R.writeRecipe(me, { mode: "dish", q: "peanut noodles", prefs: { allergies: ["peanut"] } });
  assert.match(r.recipe.note, /Swapped peanut butter/); assert.ok(!r.recipe.ing.join(" ").toLowerCase().includes("peanut"));
});
await t("not food doesn't use up a recipe", async () => {
  const before = await R.recipesLeft(me);
  assert.equal(await code(R.writeRecipe(me, { mode: "dish", q: "a rock" })), 400);
  assert.equal(await R.recipesLeft(me), before);
  assert.equal(await code(R.writeRecipe(me, { mode: "dish", q: "x" })), 400, "too short");
});
await t("10 recipes a day, then a friendly stop", async () => {
  const u = U(9, "busy@example.com");
  for (let i = 0; i < 10; i++) await R.writeRecipe(u, { mode: "dish", q: "soup " + i });
  assert.equal(await code(R.writeRecipe(u, { mode: "dish", q: "one more" })), 429);
  assert.equal(await R.recipesLeft(u), 0);
});
await t("photos: checked before saving; only you and food friends can see them", async () => {
  assert.equal(await code(A.saveAvatar(me, "data:image/png;base64,AAAA")), 400, "JPEG only");
  assert.equal((await A.saveAvatar(me, jpeg)).ok, true);
  assert.equal((await A.getAvatar(me, "me")).img, jpeg);
  assert.equal(await code(A.getAvatar(stranger, me.id)), 403, "strangers can't see it");
  await F.requestFriend(me, pal.email, "Pal", "Cook"); await F.answerRequest(pal, me.id, true, "Pal");
  assert.equal((await A.getAvatar(pal, me.id)).img, jpeg, "friends can");
  process.env.MOCK_REJECT_PHOTOS = "1";
  const bad = await code(A.saveAvatar(me, jpeg)); process.env.MOCK_REJECT_PHOTOS = "";
  assert.equal(bad, 400, "a photo that fails the check is refused");
  assert.equal((await A.getAvatar(me, "me")).img, jpeg, "the old photo stays");
  await A.saveAvatar(me, null); assert.equal((await A.getAvatar(me, "me")).img, null, "removed");
});
await t("map: friends' favorite spots (with places), never their other ratings", async () => {
  await F.savePub(me, { name: "Cook", favs: [{ n: "Birria Tacos", rest: "El Toro", r: 5, ll: [35.30631, -78.60891] }, { n: "No Place", rest: "?", r: 4 }, { n: "Meh", rest: "X", r: 2, ll: [1, 1] }] });
  const m = await F.friendMap(pal);
  assert.deepEqual(m.spots.map(x => x.n), ["Birria Tacos"]); assert.deepEqual(m.spots[0].ll, [35.30631, -78.60891]); assert.equal(m.spots[0].who, "Cook");
  assert.equal((await F.friendMap(stranger)).spots.length, 0);
});
await t("map: loaded squares show up after an area is scanned", async () => {
  await C.work(38.6207, -75.1514, 2, 8000);
  const c = await C.coverage(38.55, -75.25, 38.7, -75.05); assert.ok(c.cells.length > 0, "some squares");
  assert.equal(c.cells[0].length, 4);
  assert.equal((await C.coverage(20, -120, 50, -70)).tooBig, true, "too far zoomed out");
});
await t("feed: friends-only posts and photos, Yum, delete, 10 a day", async () => {
  assert.equal(await code(P.createPost(me, { img: jpeg })), 400, "needs a dish name");
  const { pid } = await P.createPost(me, { img: jpeg, dish: "Birria Tacos", rest: "El Toro", r: 5, cap: "<b>so good</b>", ll: [35.3, -78.6], f: "mexican", tags: ["spicy", "bad tag!"] });
  const f = await P.feed(pal); assert.equal(f.posts.length, 1); assert.equal(f.posts[0].who, "Cook"); assert.ok(!/[<>]/.test(f.posts[0].cap), "no HTML in captions"); assert.deepEqual(f.posts[0].tags, ["spicy"]);
  assert.equal((await P.postImage(pal, me.id, pid)).img, jpeg, "friend sees the photo");
  assert.equal(await code(P.postImage(stranger, me.id, pid)), 403, "a stranger can't");
  assert.equal((await P.feed(stranger)).posts.length, 0);
  assert.equal((await P.yum(pal, me.id, pid, true)).yums, 1); assert.equal((await P.yum(pal, me.id, pid, true)).yums, 1, "one Yum per person");
  assert.equal(await code(P.yum(stranger, me.id, pid, true)), 403);
  process.env.MOCK_REJECT_PHOTOS = "1"; assert.equal(await code(P.createPost(me, { img: jpeg, dish: "Card" })), 400); process.env.MOCK_REJECT_PHOTOS = "";
  await P.deletePost(me, pid); assert.equal((await P.feed(pal)).posts.length, 0); assert.equal(await code(P.postImage(pal, me.id, pid)), 404);
  const u = U(8, "poster@example.com"); for (let i = 0; i < 10; i++) await P.createPost(u, { img: jpeg, dish: "Dish " + i });
  assert.equal(await code(P.createPost(u, { img: jpeg, dish: "One more" })), 429);
  const mine = await P.feed(u); assert.equal(mine.posts.length, 10); assert.equal(mine.posts[0].dish, "Dish 9", "newest first");
});
console.log("\n" + ok + " recipe, photo and map server checks passed.");

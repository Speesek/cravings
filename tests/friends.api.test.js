// Food friends, server side: node tests/friends.api.test.js
import assert from "node:assert/strict";
process.env.MOCK = "1"; process.env.DB_FILE = ":memory:";
const F = await import("../lib/friends.js");
const U = (n, e) => ({ id: "00000000-0000-4000-8000-00000000000" + n, email: e });
const A = U(1, "titan@example.com"), B = U(2, "Sam@Example.com"), C = U(3, "alex@example.com"), D = U(4, "a_x@example.com"), E = U(5, "abx@example.com");
let ok = 0; const t = async (n, fn) => { await fn(); ok++; console.log("  ✓ " + n); };
const code = async p => { try { await p; return 200; } catch (e) { return e.status || 500; } };
const tvA = { spicy: 2, cheese: 1.5, "f:mexican": 2, sweet: -1 }, tvB = { spicy: 1.8, cheese: 1, "f:mexican": 1.5, seafood: 1 };

await t("a request needs a yes: until then nobody sees anything", async () => {
  await F.savePub(A, { name: "Titan", lv: 1, lvn: "Taste Tester", icon: "🥄", st: 3, badges: ["first", "roll3", "<b>"], favs: [{ n: "Birria Tacos", rest: "El Toro", r: 5, f: "mexican" }, { n: "Meh Salad", rest: "X", r: 2 }], tv: tvA });
  await F.savePub(B, { name: "Sam", lv: 0, tv: tvB, favs: [{ n: "Spicy Tuna Roll", rest: "Sakura", r: 4 }] });
  assert.deepEqual(await F.requestFriend(A, "sam@example.com", "Sam", "Titan"), { ok: true, sent: true });
  assert.equal(await code(F.viewFriend(A, B.id)), 403, "no peeking before they say yes");
  const sb = await F.listFriends(B); assert.equal(sb.inc.length, 1); assert.equal(sb.inc[0].name, "Titan");
  const ta = await F.listFriends(A); assert.deepEqual(ta.out.map(o => o.name), ["Sam"]); assert.equal(ta.friends.length, 0);
});
await t("can't friend yourself or a junk email", async () => {
  assert.equal(await code(F.requestFriend(A, "TITAN@example.com")), 400);
  assert.equal(await code(F.requestFriend(A, "nope")), 400);
});
await t("accepting makes it both ways; friends see level, badges and 4-5 star favorites only", async () => {
  await F.answerRequest(B, A.id, true, "Sam");
  const a = await F.listFriends(A), b = await F.listFriends(B);
  assert.equal(a.friends[0].name, "Sam"); assert.equal(b.friends[0].name, "Titan"); assert.equal(b.inc.length, 0); assert.equal(a.out.length, 0);
  const v = await F.viewFriend(B, A.id);
  assert.equal(v.name, "Titan"); assert.equal(v.lvn, "Taste Tester"); assert.deepEqual(v.badges, ["first", "roll3"]);
  assert.deepEqual(v.favs.map(f => f.n), ["Birria Tacos"], "only 4-5 star dishes");
  assert.equal(v.tv, undefined, "taste numbers never leave the server");
  assert.ok(!("nogo" in v) && !("al" in v), "no never-eats or allergies");
});
await t("taste match is a percentage plus the foods you both love", async () => {
  const v = await F.viewFriend(A, B.id);
  assert.ok(v.match >= 80 && v.match <= 100, "close tastes match high: " + v.match);
  assert.deepEqual(v.both.sort(), ["cheese", "f:mexican", "spicy"]);
  await F.savePub(C, { name: "Alex", tv: { spicy: -3, cheese: -2, "f:mexican": -2, sweet: 3 } });
  await F.requestFriend(C, "titan@example.com", "Titan", "Alex"); await F.answerRequest(A, C.id, true, "Titan");
  const x = await F.viewFriend(A, C.id); assert.ok(x.match < 30, "opposite tastes match low: " + x.match); assert.deepEqual(x.both, []);
});
await t("if they already asked you, asking back just makes you friends", async () => {
  await F.requestFriend(D, "abx@example.com", "Abx", "Dee");
  const r = await F.requestFriend(E, "a_x@example.com", "Dee", "Abx"); assert.equal(r.friends, true);
  assert.equal((await F.listFriends(E)).friends.length, 1);
});
await t("an underscore in an email never shows someone else's requests", async () => {
  await F.requestFriend(A, "abx@example.com", "Abx", "Titan");
  const d = await F.listFriends(D); assert.equal(d.inc.length, 0, "a_x@ must not see requests for abx@");
});
await t("declining and removing", async () => {
  const before = (await F.listFriends(E)).inc.length; assert.equal(before, 1);
  await F.answerRequest(E, A.id, false); assert.equal((await F.listFriends(E)).inc.length, 0);
  await F.removeFriend(A, B.id);
  assert.equal(await code(F.viewFriend(A, B.id)), 403); assert.equal(await code(F.viewFriend(B, A.id)), 403);
  assert.ok(!(await F.listFriends(B)).friends.some(f => f.uid === A.id));
});
console.log("\n" + ok + " friend server checks passed.");

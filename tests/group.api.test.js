// Group picks, server side: node tests/group.api.test.js
import assert from "node:assert/strict";
process.env.MOCK = "1"; process.env.DB_FILE = ":memory:";
const G = await import("../lib/groups.js");
const U = (n, e) => ({ id: "00000000-0000-4000-8000-00000000000" + n, email: e });
const A = U(1, "titan@example.com"), B = U(2, "Sam@Example.com"), C = U(3, "alex@example.com"), D = U(4, "dee@example.com"), E = U(5, "eve@example.com"), F = U(6, "fay@example.com");
let ok = 0; const t = async (n, fn) => { await fn(); ok++; console.log("  ✓ " + n); };
const code = async p => { try { await p; return 200; } catch (e) { return e.status || 500; } };
let g;
await t("host creates a group: meal, area, invites by email (dupes, self and junk dropped)", async () => {
  g = await G.createGroup(A, { name: "Titan", meal: 2, area: { lat: 35.3063, lng: -78.6089, mi: 10, label: "Dunn, NC" },
    invites: [{ email: "sam@example.com", name: "Sam" }, { email: "SAM@example.com" }, { email: "titan@example.com" }, { email: "nope" }, { email: "alex@example.com", name: "Alex" }] });
  const v = await G.viewGroup(A, g.id);
  assert.equal(v.people.length, 3); assert.deepEqual(v.people.map(p => p.name), ["Titan", "Sam", "Alex"]);
  assert.equal(v.isHost, true); assert.ok(v.token);
});
await t("invitees see it on their home screen; strangers can't see it without the link", async () => {
  assert.equal((await G.myInvites(B)).length, 1, "email match is case-insensitive");
  assert.equal((await G.myInvites(D)).length, 0);
  assert.equal(await code(G.viewGroup(D, g.id)), 403);
  const v = await G.viewGroup(D, g.id, g.token); assert.equal(v.member, false); assert.equal(v.token, undefined, "only the host gets the link token");
});
await t("joining: invited by email, or anyone with the link; never more than 5", async () => {
  await G.joinGroup(B, g.id, "", "Sam"); await G.joinGroup(D, g.id, g.token, "Dee");
  assert.equal(await code(G.joinGroup(E, g.id, "wrong")), 403);
  await G.joinGroup(C, g.id, ""); await G.joinGroup(E, g.id, g.token);
  assert.equal(await code(G.joinGroup(F, g.id, g.token)), 409);
  const v = await G.viewGroup(A, g.id); assert.equal(v.people.length, 5);
});
await t("each person shares only dish scores; members can read them, the link alone can't", async () => {
  const items = [["B:p1:wings", "place_one_123", "Hot Wings", 0.81, 92], ["B:p2:salad", "place_two_456", "Cobb Salad", 0.5, 71], ["bad"], ["k", "x", "n", 1, 500]];
  await G.submitScores(A, g.id, items); await G.submitScores(B, g.id, items.slice(0, 2));
  const v = await G.viewGroup(B, g.id, "", true);
  assert.equal(v.scores.length, 2); assert.equal(v.scores[0].items.length, 2, "junk rows dropped");
  assert.ok(!JSON.stringify(v).includes("nogo") && !JSON.stringify(v).includes("allerg"));
  assert.equal((await G.viewGroup(F, g.id, g.token, true)).scores, undefined);
  assert.equal(v.people.filter(p => p.done).length, 2);
});
await t("the first result wins; invites disappear once it's picked", async () => {
  const r1 = await G.saveResult(B, g.id, { rid: "place_one_123", rest: "Wing Spot", dishes: [{ who: "Titan", key: "B:p1:wings", name: "Hot Wings", pct: 92 }, { who: "Sam", key: "B:p1:fries", name: "Fries", pct: 88 }] });
  const r2 = await G.saveResult(A, g.id, { rid: "place_two_456", rest: "Other", dishes: [{ who: "x", key: "k", name: "n", pct: 1 }] });
  assert.equal(r2.rest, "Wing Spot"); assert.equal((await G.viewGroup(C, g.id)).result.rest, "Wing Spot");
  assert.equal((await G.myInvites(C)).length, 0);
});
await t("a group pick bills the host; outsiders can't bill anyone", async () => {
  assert.equal((await G.billFor(B, g.id)).id, A.id);
  assert.equal(await code(G.billFor(F, g.id)), 403);
});
console.log("\n" + ok + " group server checks passed."); process.exit(0);

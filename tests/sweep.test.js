// Background search test with offline fakes: node tests/sweep.test.js
import assert from "node:assert/strict";
process.env.MOCK = "1"; process.env.DB_FILE = ":memory:"; process.env.CRON_SECRET = "test-cron";
process.env.SWEEP_SEEDS = "38.6207,-75.1514,3"; process.env.SWEEP_EXTRA_MILES = "1"; process.env.SWEEP_MENUS_PER_DAY = "10"; // the live default is 0 (free only)
const { start } = await import("../dev/server.js");
const mocks = await import("../dev/mocks.js");
const core = await import("../lib/core.js");
const { getDb } = await import("../lib/db.js");
const server = await start(8797);
const db = await getDb(), day = new Date().toISOString().slice(0, 10);
const cells = core.cellsWithin(38.6207, -75.1514, 4);
let ok = 0; const t = async (n, fn) => { await fn(); ok++; console.log("  ✓ " + n); };

await t("cron needs the secret", async () => {
  assert.equal((await fetch("http://localhost:8797/api/cron")).status, 401);
});
let first;
await t("first run finds places for free and reads at most the daily menu limit", async () => {
  const r = await fetch("http://localhost:8797/api/cron", { headers: { Authorization: "Bearer test-cron" } });
  assert.equal(r.status, 200); first = await r.json();
  const ps = await db.placesIn(cells);
  assert.ok(first.scanned > 0 && ps.length > 10, JSON.stringify(first) + " places " + ps.length);
  assert.ok(await db.count("g:sweep:" + day) <= 10);
});
await t("keeps going across runs, never past the daily limit", async () => {
  for (let i = 0; i < 6; i++) await core.sweep(40000);
  assert.equal(await db.count("g:sweep:" + day), 10);
  const ps = await db.placesIn(cells);
  assert.ok(ps.some(p => p.status === "new"), "some menus wait for tomorrow");
  assert.ok(ps.filter(p => p.status !== "new").length <= 10 + 1);
});
await t("an area searched end to end is marked done", async () => {
  const done = await db.docsLike("sweep/done/", 10);
  assert.equal(done.length, 1, JSON.stringify(done));
  const again = await core.sweep(40000); assert.equal(again.scanned, 0);
});
await t("areas people use are remembered (to the box, not the exact spot) and grow the search", async () => {
  await core.recordArea(38.70123, -75.2111, 5); await core.recordArea(38.70123, -75.2111, 5);
  const a = await db.docsLike("sweep/areas/", 10);
  assert.equal(a.length, 1); assert.equal(a[0].data.hits, 1); assert.notEqual(a[0].data.lat, 38.70123);
  const areas = await core.sweepAreas(); assert.equal(areas[0].mi, 5); assert.equal(areas.length, 2);
});
await t("if Claude runs out of credit it pauses without marking places bad", async () => {
  core.CFG.sweepPerDay = 30;
  const orig = mocks.claude.read; mocks.claude.read = async () => { throw new Error('claude 400 {"type":"error","error":{"message":"Your credit balance is too low"}}'); };
  const before = (await db.placesIn(cells)).filter(p => p.status === "new");
  const r = await core.sweep(40000);
  const after = await db.placesIn(cells);
  mocks.claude.read = orig;
  assert.ok(r.built <= 4, "stopped after one batch: " + r.built);
  for (const p of before) { const q = after.find(x => x.place_id === p.place_id); assert.ok(q.status !== "error" && !(q.tries > 0), q.place_id + " " + q.status + " " + q.tries); }
});
await t("old menus get re-read", async () => {
  const ready = (await db.placesIn(cells)).filter(p => p.status === "ready" && !p.chain)[0]; assert.ok(ready);
  await db.updatePlace(ready.place_id, { built_at: "2020-01-01T00:00:00.000Z" });
  core.CFG.sweepPerDay = 1000; for (let i = 0; i < 12; i++) { const r = await core.sweep(40000); if (r.refreshed) break; }
  const p = (await db.placesIn(cells)).find(x => x.place_id === ready.place_id);
  assert.ok(p.built_at > "2025", p.built_at);
});
console.log("\n" + ok + " background search checks passed. Fake calls: " + JSON.stringify(mocks.calls));
server.close(); process.exit(0);

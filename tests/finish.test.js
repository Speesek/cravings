// Background search finishes towns people opened, even if they closed the app: node tests/finish.test.js
import assert from "node:assert/strict";
process.env.MOCK = "1"; process.env.DB_FILE = ":memory:";
process.env.SWEEP_MENUS_PER_DAY = "0"; process.env.SWEEP_SEEDS = "0,0,2"; process.env.SWEEP_RING_MILES = "1"; process.env.SWEEP_MAX_MILES = "9";
const core = await import("../lib/core.js");
const { getDb } = await import("../lib/db.js");
const db = await getDb(), day = new Date().toISOString().slice(0, 10);
const LAT = 38.6207, LNG = -75.1514, MI = 3;
let ok = 0; const t = async (n, fn) => { await fn(); ok++; console.log("  ✓ " + n); };

await t("someone opens Long Neck and closes the app a second later", async () => {
  await core.recordArea(LAT, LNG, MI);
  await core.work(LAT, LNG, MI, 600);
  const cat = await core.catalog(LAT, LNG, MI); assert.notEqual(cat.status, "ready", "still loading when they leave");
});
await t("the background search finishes their town, menus included, on free-only", async () => {
  for (let i = 0; i < 30; i++) { await core.sweep(40000); if ((await core.catalog(LAT, LNG, MI)).status === "ready") break; }
  const cat = await core.catalog(LAT, LNG, MI);
  assert.equal(cat.status, "ready", JSON.stringify(cat.progress));
  const inside = await db.placesIn(core.cellsWithin(LAT, LNG, MI));
  assert.ok(inside.length > 10 && inside.every(p => p.status !== "new"), "every place in their town was handled");
  assert.ok(Object.keys(cat.places).length > 5, "dishes ready: " + Object.keys(cat.places).length);
  assert.equal(await db.count("g:sweep:" + day), 0, "didn't touch the free-only budget");
});
await t("towns nobody opened only get places found (free), no menus", async () => {
  for (let i = 0; i < 30; i++) { const r = await core.sweep(40000); if (!r.scanned) break; }
  const outerCells = core.cellsWithin(LAT, LNG, 9), innerSet = new Set(core.cellsWithin(LAT, LNG, MI + 0.8));
  const outer = (await db.placesIn(outerCells.filter(c => !innerSet.has(c))));
  assert.ok(outer.length > 0, "the rings around them were searched");
  assert.ok(outer.some(p => p.status === "new"), "but their menus weren't read");
});
console.log("\n" + ok + " finish-the-town checks passed.");
process.exit(0);

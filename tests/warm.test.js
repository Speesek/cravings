// First visit warms the rough area: node tests/warm.test.js
import assert from "node:assert/strict";
process.env.MOCK = "1"; process.env.DB_FILE = ":memory:"; process.env.SWEEP_MENUS_PER_DAY = "0"; process.env.SWEEP_SEEDS = "0,0,2";
const { start } = await import("../dev/server.js");
const core = await import("../lib/core.js");
const server = await start(8787); const B = "http://localhost:8787";
let ok = 0; const t = async (n, fn) => { await fn(); ok++; console.log("  ✓ " + n); };
await t("no location info (or outside the US): does nothing", async () => {
  assert.deepEqual(await (await fetch(B + "/api/warm")).json(), { ok: false });
});
await t("a first-timer's rough city starts loading before they search, and the background search finishes it", async () => {
  const j = await (await fetch(B + "/api/warm?lat=38.6207&lng=-75.1514&city=Long%20Neck&st=DE")).json();
  assert.deepEqual(j, { ok: true, label: "Long Neck, DE" });
  const a = await core.sweepAreas(); assert.ok(a.some(x => x.last), "remembered as an opened area");
  for (let i = 0; i < 30; i++) { await core.sweep(40000); if ((await core.catalog(38.6207, -75.1514, core.CFG.radius)).status === "ready") break; }
  const cat = await core.catalog(38.6207, -75.1514, core.CFG.radius);
  assert.equal(cat.status, "ready"); assert.ok(Object.keys(cat.places).length > 10, "menus read");
});
console.log("\n" + ok + " warm-up checks passed."); server.close(); process.exit(0);

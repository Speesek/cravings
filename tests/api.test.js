// End-to-end API test with offline fakes: MOCK=1 node tests/api.test.js
import assert from "node:assert/strict";
process.env.MOCK = "1"; process.env.DB_FILE = ":memory:"; process.env.FREE_PICKS_PER_DAY = "5";
const { start } = await import("../dev/server.js");
const { calls } = await import("../dev/mocks.js");
const server = await start(8799);
const U = "test-11111111-1111-4111-8111-111111111111", U2 = "test-22222222-2222-4222-8222-222222222222";
const api = async (path, opt = {}, tok = U) => {
  const r = await fetch("http://localhost:8799" + path, { ...opt, headers: { "Content-Type": "application/json", ...(tok ? { Authorization: "Bearer " + tok } : {}) } });
  return { status: r.status, j: await r.json().catch(() => null) };
};
let ok = 0; const t = async (name, fn) => { await fn(); ok++; console.log("  ✓ " + name); };

await t("health + config", async () => {
  assert.equal((await api("/api/health", {}, null)).j.ok, true);
  const c = (await api("/api/config", {}, null)).j; assert.equal(c.free, 5);
});
await t("sign-in required", async () => { assert.equal((await api("/api/nearby?lat=38.62&lng=-75.15", {}, null)).status, 401); });
await t("geocode", async () => {
  const g = (await api("/api/geocode?q=Long%20Neck%2C%20DE")).j; assert.equal(g.label, "Long Neck, DE");
  assert.equal((await api("/api/geocode?q=Nowhere%20XYZ")).status, 404);
});

let cat;
await t("nearby scans the area, reads menus, and reaches ready", async () => {
  for (let i = 0; i < 12; i++) { cat = (await api("/api/nearby?lat=38.6207&lng=-75.1514&mi=12")).j; if (cat.status === "ready") break; }
  assert.equal(cat.status, "ready", JSON.stringify(cat.progress));
  assert.ok(Object.keys(cat.places).length >= 44, "places " + Object.keys(cat.places).length);
  assert.ok(cat.dishes.length >= 180, "dishes " + cat.dishes.length);
  assert.equal(cat.remaining, 5);
  const byName = n => Object.values(cat.places).find(p => p.n && p.n.includes(n)) || Object.entries(cat.places).find(([id]) => false);
  const capri = Object.values(cat.places).find(p => p.chain === "capriottis"), grotto = Object.values(cat.places).find(p => p.chain === "grotto-pizza");
  assert.ok(capri && capri.fast === 1, "Capriotti's counts as fast food: " + JSON.stringify(capri));
  assert.ok(grotto && grotto.fast === 0, "Grotto Pizza is a chain, not fast food: " + JSON.stringify(grotto));
  assert.ok(Object.values(cat.places).some(p => !p.chain && p.fast === 0), "local spots are neither");
});
await t("never keeps invented items", async () => { assert.ok(!cat.dishes.some(d => /Thermidor/.test(d[1]))); });
await t("site names come from the restaurant's own page", async () => {
  const og = Object.values(cat.places).find(p => /Ocean Grill/.test(p.n)); assert.ok(og, "Ocean Grill site name");
});
await t("coffee shops and chains are included; chain menu read once", async () => {
  const sb = Object.entries(cat.places).filter(([, p]) => p.chain === "starbucks");
  assert.equal(sb.length, 2, "both Starbucks locations");
  assert.ok(cat.dishes.some(d => d[1] === "Caramel Frappuccino"));
  assert.ok(Object.values(cat.places).some(p => p.k === "coffee"));
});
await t("no-website and non-food places are left out of dish rounds", async () => {
  assert.ok(!cat.places["ChIJmockNoWebsiteTacoTruck3"]); assert.ok(!cat.places["ChIJmockGasStationNotFood04"]);
  assert.ok(cat.progress.nomenu >= 1);
});
await t("second visit costs nothing extra", async () => {
  const before = { ...calls }; const again = (await api("/api/nearby?lat=38.6207&lng=-75.1514&mi=12")).j;
  assert.equal(again.status, "ready"); assert.equal(calls.details, before.details); assert.equal(calls.claude, before.claude); assert.equal(calls.search, before.search);
});

const ids = Object.keys(cat.places).slice(0, 5);
await t("live details for final picks, hours converted", async () => {
  const r = (await api("/api/details", { method: "POST", body: JSON.stringify({ ids, game: "g1" }) })).j;
  assert.equal(Object.keys(r.places).length, 5); assert.equal(r.remaining, 4);
  const p = Object.values(r.places)[0]; assert.ok(p.gn && Array.isArray(p.h) && p.h.length === 7, JSON.stringify(p));
  const r2 = (await api("/api/details", { method: "POST", body: JSON.stringify({ ids: ids.slice(0, 2), game: "g1" }) })).j;
  assert.equal(r2.remaining, 4, "same game doesn't use another pick");
});
await t("5 free picks per day, then a friendly stop", async () => {
  for (let g = 2; g <= 5; g++) assert.equal((await api("/api/details", { method: "POST", body: JSON.stringify({ ids, game: "g" + g }) })).status, 200);
  const r = await api("/api/details", { method: "POST", body: JSON.stringify({ ids, game: "g6" }) });
  assert.equal(r.status, 429); assert.match(r.j.error, /5 free picks/);
  assert.equal((await api("/api/me")).j.remaining, 0);
  assert.equal((await api("/api/me", {}, U2)).j.remaining, 5, "other users unaffected");
});
await t("player docs are private to their owner", async () => {
  const k = "B:" + ids[0] + ":test-dish";
  const put = await api("/api/doc", { method: "PUT", body: JSON.stringify({ path: "votes/11111111-1111-4111-8111-111111111111", data: { r: { [k]: { r: 5, n: "Test Dish", rest: "Test", f: "seafood", w: [0, 0, -1, 1], at: Date.now() } }, p: {} } }) });
  assert.equal(put.status, 200);
  assert.equal((await api("/api/doc?path=votes/11111111-1111-4111-8111-111111111111", {}, U2)).status, 403);
  const got = (await api("/api/doc?path=votes/11111111-1111-4111-8111-111111111111")).j; assert.equal(got.exists, true);
});
await t("community scores include wait times", async () => {
  const c = (await api("/api/community")).j, k = Object.keys(c)[0];
  assert.equal(c[k].n, 1); assert.equal(c[k].why[3][1], 1);
});
await t("trending near you", async () => {
  const tr = (await api("/api/trending?lat=38.6207&lng=-75.1514&mi=12")).j.items; assert.equal(tr.length, 1); assert.equal(tr[0].name, "Test Dish");
  const far = (await api("/api/trending?lat=35.3&lng=-78.6&mi=10")).j.items; assert.equal(far.length, 0);
});
console.log(`\n${ok} API checks passed. Fake calls: ${JSON.stringify(calls)}`);
server.close(); process.exit(0);

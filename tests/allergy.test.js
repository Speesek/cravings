// Allergies in the food profile: node tests/allergy.test.js
import assert from "node:assert/strict";
import { createRequire } from "node:module";
const require = createRequire(import.meta.url);
const { chromium } = require("/opt/node22/lib/node_modules/playwright");
process.env.MOCK = "1"; process.env.DB_FILE = ":memory:"; process.env.FREE_PICKS_PER_DAY = "50";
const { start } = await import("../dev/server.js");
const server = await start(8793); const B = "http://localhost:8793";
const browser = await chromium.launch({ executablePath: "/usr/bin/google-chrome", args: ["--no-sandbox"] });
const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, geolocation: { latitude: 38.6207, longitude: -75.1514 }, permissions: ["geolocation"], timezoneId: "America/New_York" });
const pg = await ctx.newPage(); const errs = [];
await pg.clock.install({ time: new Date("2026-12-11T12:15:00-05:00") }); await pg.clock.resume();
pg.on("pageerror", e => errs.push(e.message));
await pg.route("**/fonts.googleapis.com/**", r => r.abort());
let ok = 0; const t = async (n, fn) => { await fn(); ok++; console.log("  ✓ " + n); };
const T = (f, ...a) => pg.evaluate(([f, a]) => window.CRAVINGS_T[f](...a), [f, a]);

await t("sign in", async () => {
  await pg.goto(B); await pg.waitForSelector("#signf"); await pg.fill("#em", "allergy@example.com"); await pg.fill("#pw", "pizza123");
  await pg.click("#signf button"); await pg.waitForSelector("#locf");
  await pg.waitForSelector(".host svg.masc.p-wave"); // waves hello on the home screen
});
await t("the food profile has an Allergies section; picks are saved and come back after a reload", async () => {
  await pg.click("#prof"); await pg.waitForSelector("#fpme"); await pg.click("#fpme"); await pg.waitForSelector("#fpa");
  const labels = await pg.$$eval("#fpa .opt", b => b.map(x => x.textContent));
  assert.equal(labels.length, 9, labels.join(", "));
  const heats = await pg.$$eval("#fph .opt", b => b.map(x => x.textContent));
  assert.equal(heats.length, 5, heats.join(" | ")); assert.match(heats[0], /No heat/); assert.match(heats[4], /Extra hot/);
  await pg.click('#fph [data-h="4"]');
  await pg.click('#fpa [data-a="peanut"]'); await pg.click('#fpa [data-a="shellfish"]'); await pg.fill("#fpat", "coconut");
  await pg.screenshot({ path: "/home/claude/cravings/tests/shot_allergies.png", fullPage: true });
  await pg.click("#fps"); await pg.waitForTimeout(1000);
  await pg.goto(B); await pg.waitForSelector("#locf"); await pg.waitForTimeout(1500);
  await pg.click("#prof"); await pg.waitForSelector("#fpme"); await pg.click("#fpme"); await pg.waitForSelector("#fpa");
  assert.equal(await pg.getAttribute('#fpa [data-a="peanut"]', "aria-pressed"), "true");
  assert.equal(await pg.getAttribute('#fpa [data-a="shellfish"]', "aria-pressed"), "true");
  assert.equal(await pg.getAttribute('#fpa [data-a="dairy"]', "aria-pressed"), "false");
  assert.equal(await pg.inputValue("#fpat"), "coconut");
  assert.equal(await pg.getAttribute('#fph [data-h="4"]', "aria-pressed"), "true", "Extra hot is remembered");
  await pg.click("#fpx");
});
await t("dishes that list a peanut are hidden; everyday ones get a reminder", async () => {
  await pg.goto(B); await pg.waitForSelector("#locf"); await pg.click("#useme"); await pg.click("#go"); await pg.waitForSelector(".opt, #scard", { timeout: 90000 });
  for (const n of ["Reese's Peanut Butter Cups", "Snickers", "Planters Salted Peanuts", "Peanut M&M's"]) assert.deepEqual(await T("allergy", n), { hide: true }, n);
  const kk = await T("allergy", "Kit Kat"); assert.equal(kk.hide, false); assert.deepEqual(kk.risk, []); assert.ok(kk.names.includes("peanut"));
  const tm = await T("allergy", "Trail Mix"); assert.equal(tm.hide, false); assert.ok(tm.risk.includes("peanut"), "trail mix is risky for peanuts");
});
await t("shellfish and the typed allergy are hidden too", async () => {
  const names = await T("items");
  const shrimp = names.filter(n => /shrimp|crab|scallop|lobster|oyster|clam/i.test(n));
  assert.ok(shrimp.length, "fixtures have shellfish dishes");
  for (const n of shrimp) assert.equal((await T("allergy", n)).hide, true, n);
  const coco = names.filter(n => /coconut/i.test(n));
  for (const n of coco) assert.equal((await T("allergy", n)).hide, true, n);
  console.log("    hidden: " + shrimp.length + " shellfish dishes, " + coco.length + " coconut dishes");
});
await t("a whole game never offers a dish that lists your allergen", async () => {
  let s, seen = [];
  for (let i = 0; i < 30; i++) {
    await pg.waitForTimeout(250);
    if (await pg.$(".wn")) break;
    if (await pg.$(".dcard")) { seen.push(await pg.textContent(".duel")); await (await pg.$$(".dcard"))[0].click(); continue; }
    if (await pg.$("#scard")) { await (await pg.$$(".side"))[0].click(); continue; }
    if (await pg.$("#fps")) { await pg.click("#fps"); continue; }
    const o = await pg.$$(".opt"); if (o.length) { await o[Math.min(1, o.length - 1)].click(); const nx = await pg.$("#next"); if (nx) await nx.click(); }
  }
  const res = await pg.textContent("#app");
  for (const txt of seen.concat([res.split("Why")[0]])) assert.ok(!/peanut|shrimp|crab|lobster|scallop|coconut/i.test(txt), "allergen showed up: " + txt.slice(0, 200));
  assert.match(res, /Tell them about your|Check the label|often has/, "the result reminds about the allergy");
  assert.ok(await pg.$(".cheer svg.masc.p-cheer"), "the donut cheers for the pick");
});
console.log("\n" + ok + " allergy checks passed. Page errors: " + (errs.length ? errs.join(" | ") : "none"));
await browser.close(); server.close(); process.exit(errs.length ? 1 : 0);

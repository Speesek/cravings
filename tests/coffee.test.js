// "Just coffee": node tests/coffee.test.js
import assert from "node:assert/strict";
import { createRequire } from "node:module";
const require = createRequire(import.meta.url);
const { chromium } = require("/opt/node22/lib/node_modules/playwright");
process.env.MOCK = "1"; process.env.DB_FILE = ":memory:"; process.env.FREE_PICKS_PER_DAY = "50";
const { start } = await import("../dev/server.js");
const server = await start(8789); const B = "http://localhost:8789";
const browser = await chromium.launch({ executablePath: "/usr/bin/google-chrome", args: ["--no-sandbox"] });
const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, geolocation: { latitude: 38.6207, longitude: -75.1514 }, permissions: ["geolocation"], timezoneId: "America/New_York" });
const pg = await ctx.newPage(); const errs = [];
await pg.clock.install({ time: new Date("2026-12-11T09:15:00-05:00") }); await pg.clock.resume();
pg.on("pageerror", e => errs.push(e.message));
await pg.route("**/fonts.googleapis.com/**", r => r.abort());
let ok = 0; const t = async (n, fn) => { await fn(); ok++; console.log("  ✓ " + n); };

await t("sign in; warm up the area once", async () => {
  await pg.goto(B); await pg.waitForSelector("#signf"); await pg.fill("#em", "coffee@example.com"); await pg.fill("#pw", "pizza123");
  await pg.click("#signf button"); await pg.waitForSelector("#locf");
  await pg.click("#useme"); await pg.click("#go"); await pg.waitForSelector(".opt, #scard", { timeout: 120000 });
  if (await pg.$("#fps")) await pg.click("#fps");
});
await t("☕ Just coffee skips 'What are we eating?', asks coffee pairs, and picks a coffee drink", async () => {
  await pg.goto(B); await pg.waitForSelector('[data-mode="coffee"]'); await pg.click('[data-mode="coffee"]'); await pg.click("#go");
  try { await pg.waitForSelector(".opt, #scard, .dcard", { timeout: 20000 }); } catch (e) { console.log("SCREEN:", (await pg.textContent("#app")).slice(0, 400)); throw e; }
  const titles = [], groups = [];
  for (let i = 0; i < 25; i++) {
    await pg.waitForTimeout(250); if (await pg.$(".wn")) break;
    const qt = await pg.textContent(".qt").catch(() => ""); titles.push(qt);
    if (await pg.$("#scard")) { groups.push(await pg.getAttribute("#scard", "data-g")); await (await pg.$$(".side"))[0].click(); continue; }
    if (await pg.$(".dcard")) { await (await pg.$$(".dcard"))[0].click(); continue; }
    if (await pg.$("#fps")) { await pg.click("#fps"); continue; }
    const o = await pg.$$(".opt"); if (o.length) { await o[Math.min(1, o.length - 1)].click(); const nx = await pg.$("#next"); if (nx) await nx.click(); }
  }
  assert.ok(!titles.some(x => /What are we eating/.test(x)), titles.join(" | "));
  assert.ok(titles.some(x => /Hot, or iced\?/.test(x)), "asks hot or iced: " + titles.join(" | "));
  assert.ok(titles.some(x => /bite with it/.test(x)), "offers a bite at the end");
  assert.ok(!titles.some(x => /How do you like it\?|Hot, iced or blended\?/.test(x)), "no list questions");
  const res = await pg.textContent("#app"); assert.ok(await pg.$(".wn"), "a pick");
  console.log("    questions: " + titles.filter(Boolean).join(" | ")); console.log("    pick: " + (await pg.textContent(".wn")));
});
await t("the bite pair offers 'Just the drink' instead of Neither", async () => {
  await pg.goto(B); await pg.waitForSelector('[data-mode="coffee"]'); await pg.click('[data-mode="coffee"]'); await pg.click("#go");
  for (let i = 0; i < 25; i++) {
    await pg.waitForTimeout(250); if (await pg.$(".wn")) break;
    const qt = await pg.textContent(".qt").catch(() => "");
    if (/bite with it/.test(qt)) { assert.equal((await pg.textContent("#neither")).trim(), "Just the drink"); await pg.click("#neither"); continue; }
    if (await pg.$("#scard")) { await (await pg.$$(".side"))[1].click(); continue; }
    if (await pg.$(".dcard")) { await (await pg.$$(".dcard"))[0].click(); continue; }
    const o = await pg.$$(".opt"); if (o.length) { await o[0].click(); const nx = await pg.$("#next"); if (nx) await nx.click(); }
  }
  assert.ok(await pg.$(".wn"), "a pick");
});
await t("the How far? buttons don't flip Just me / Me + my person", async () => {
  await pg.goto(B); await pg.waitForSelector("#locf"); await pg.waitForTimeout(1200);
  assert.equal(await pg.getAttribute('[data-mode="coffee"]', "aria-pressed"), "true", "Just coffee stays picked");
  assert.match(await pg.textContent("#go"), /coffee/i);
  const before = await pg.evaluate(() => localStorage.getItem("craving-who"));
  await pg.click('.seg.far [data-mi="20"]'); await pg.waitForTimeout(500);
  assert.equal(await pg.evaluate(() => localStorage.getItem("craving-who")), before);
});
console.log("\n" + ok + " coffee checks passed. Page errors: " + (errs.length ? errs.join(" | ") : "none"));
await browser.close(); server.close(); process.exit(errs.length ? 1 : 0);

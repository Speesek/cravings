// "What people say about it": node tests/says.test.js
import assert from "node:assert/strict";
import { createRequire } from "node:module";
const require = createRequire(import.meta.url);
const { chromium } = require("/opt/node22/lib/node_modules/playwright");
process.env.MOCK = "1"; process.env.DB_FILE = ":memory:"; process.env.FREE_PICKS_PER_DAY = "50";
const { start } = await import("../dev/server.js");
const server = await start(8786); const B = "http://localhost:8786";
const browser = await chromium.launch({ executablePath: "/usr/bin/google-chrome", args: ["--no-sandbox"] });
const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, geolocation: { latitude: 38.6207, longitude: -75.1514 }, permissions: ["geolocation"], timezoneId: "America/New_York" });
const pg = await ctx.newPage(); const errs = [];
await pg.clock.install({ time: new Date("2026-12-11T18:15:00-05:00") }); await pg.clock.resume();
pg.on("pageerror", e => errs.push(e.message)); await pg.route("**/fonts.googleapis.com/**", r => r.abort());
let ok = 0; const t = async (n, fn) => { await fn(); ok++; console.log("  ✓ " + n); };
await t("the pick shows Google reviewers' own words about that dish, with credit", async () => {
  await pg.goto(B); await pg.waitForSelector("#signf"); await pg.fill("#em", "says@example.com"); await pg.fill("#pw", "pizza123");
  await pg.click("#signf button"); await pg.waitForSelector("#locf"); await pg.click("#useme"); await pg.click("#go");
  for (let i = 0; i < 60; i++) {
    await pg.waitForTimeout(300); if (await pg.$(".wn")) break;
    if (await pg.$("#fps")) { await pg.click("#fps"); continue; }
    if (await pg.$("#scard")) { await (await pg.$$(".side"))[0].click(); continue; }
    if (await pg.$(".dcard")) { await (await pg.$$(".dcard"))[0].click(); continue; }
    const o = await pg.$$(".opt"); if (o.length) { await o[Math.min(1, o.length - 1)].click(); const nx = await pg.$("#next"); if (nx) await nx.click(); }
  }
  await pg.waitForSelector(".wn"); await pg.waitForTimeout(800);
  const dish = (await pg.textContent(".wn")).trim().toLowerCase(), says = await pg.$(".prize .says");
  assert.ok(says, "a What people say section for " + dish);
  const q = await pg.$$eval(".prize .says blockquote", b => b.map(x => x.textContent));
  assert.ok(q.length >= 1 && q.every(x => x.toLowerCase().includes(dish) && /on Google/.test(x)), q.join(" | "));
  assert.ok(!q.some(x => /Friendly staff/.test(x)), "only lines about the dish");
  const link = await pg.getAttribute(".prize .says cite a", "href"); assert.match(link, /^https:\/\/www\.google\.com\/maps\/contrib\//);
  console.log("    " + q[0]);
  await pg.screenshot({ path: "/home/claude/cravings/tests/shot_says.png", fullPage: true });
});
await t("lines only count when they're about the dish", async () => {
  const revs = [{ t: "Great service. The buffalo wings were crispy and hot! Fries were cold.", a: "A", s: 5 }, { t: "Chicken was dry.", a: "B", s: 2 }, { t: "Best General Tso's chicken around.", a: "C", s: 5 }];
  const Q = (n) => pg.evaluate(([n, r]) => window.CRAVINGS_T.quotes(n, r).map(x => x.q), [n, revs]);
  assert.deepEqual(await Q("Buffalo Wings"), ["The buffalo wings were crispy and hot!"]);
  assert.deepEqual(await Q("General Tso's Chicken"), ["Best General Tso's chicken around."], "a generic word alone (chicken) doesn't count");
  assert.deepEqual(await Q("Grilled Chicken Sandwich"), [], "'chicken' alone isn't enough");
  assert.deepEqual(await Q("Wing Basket"), ["The buffalo wings were crispy and hot!"], "wing ≈ wings");
});
console.log("\n" + ok + " what-people-say checks passed. Page errors: " + (errs.length ? errs.join(" | ") : "none"));
await browser.close(); server.close(); process.exit(errs.length ? 1 : 0);

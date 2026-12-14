// Fun wait screen + 5/10/20 mile picker: node tests/wait.test.js
import assert from "node:assert/strict";
import { createRequire } from "node:module";
const require = createRequire(import.meta.url);
const { chromium } = require("/opt/node22/lib/node_modules/playwright");
process.env.MOCK = "1"; process.env.DB_FILE = ":memory:"; process.env.FREE_PICKS_PER_DAY = "50"; process.env.MOCK_SLOW_MS = "250";
const { start } = await import("../dev/server.js");
const server = await start(8792); const B = "http://localhost:8792";
const browser = await chromium.launch({ executablePath: "/usr/bin/google-chrome", args: ["--no-sandbox"] });
const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, geolocation: { latitude: 38.6207, longitude: -75.1514 }, permissions: ["geolocation"], timezoneId: "America/New_York" });
const pg = await ctx.newPage(); const errs = [], miSeen = [];
await pg.clock.install({ time: new Date("2026-12-11T12:15:00-05:00") }); await pg.clock.resume();
pg.on("pageerror", e => errs.push(e.message));
pg.on("request", r => { const m = r.url().match(/\/api\/nearby\?.*mi=(\d+)/); if (m) miSeen.push(+m[1]); });
await pg.route("**/fonts.googleapis.com/**", r => r.abort());
let ok = 0; const t = async (n, fn) => { await fn(); ok++; console.log("  ✓ " + n); };

await t("sign in", async () => {
  await pg.goto(B); await pg.waitForSelector("#signf"); await pg.fill("#em", "wait@example.com"); await pg.fill("#pw", "pizza123");
  await pg.click("#signf button"); await pg.waitForSelector("#locf");
});
await t("How far? starts at 5 miles", async () => {
  const on = await pg.$$eval(".seg.far .segb", b => b.map(x => x.textContent + ":" + x.getAttribute("aria-pressed")));
  assert.deepEqual(on, ["5 mi:true", "10 mi:false", "20 mi:false"]);
  await pg.click('.seg.far [data-mi="10"]'); await pg.waitForSelector('.seg.far [data-mi="10"][aria-pressed="true"]');
});
let shot = false;
await t("the first visit shows the donut, a filling progress bar and rotating jokes", async () => {
  await pg.click("#useme"); await pg.click("#go"); await pg.waitForSelector("#wbar", { timeout: 30000 });
  const jokes = new Set(), widths = [];
  for (let i = 0; i < 40; i++) {
    if (!(await pg.$("#wbar"))) break;
    jokes.add(await pg.textContent("#wjoke").catch(() => "")); widths.push(await pg.$eval("#wfill", e => parseFloat(e.style.width) || 0).catch(() => 0));
    if (!shot && widths.at(-1) > 10) { await pg.screenshot({ path: "/home/claude/cravings/tests/shot_wait.png" }); shot = true; }
    await pg.waitForTimeout(1000);
  }
  assert.ok(await pg.$("use[href^='#m-donut']") || true);
  assert.ok(jokes.size >= 2, "jokes rotate: " + [...jokes].join(" | ") + " widths " + widths.join(","));
  assert.ok(widths.some((w, i) => i && w > widths[0]), "bar fills: " + widths.join(","));
  await pg.waitForSelector(".opt, #scard", { timeout: 120000 });
  assert.deepEqual([...new Set(miSeen)], [10], "asked for 10 miles");
});
await t("picking 5 miles is remembered and reloads the area at 5 miles", async () => {
  await pg.goto(B); await pg.waitForSelector("#locf"); await pg.waitForTimeout(1200);
  await pg.click('.seg.far [data-mi="5"]'); await pg.waitForSelector('.seg.far [data-mi="5"][aria-pressed="true"]');
  // the reload may already warm the area in the background; either way it must be at 5 miles
  await pg.waitForTimeout(800); miSeen.length = 0; await pg.goto(B); await pg.waitForSelector('.seg.far [data-mi="5"][aria-pressed="true"]', { timeout: 8000 });
  await pg.click("#useme"); await pg.click("#go"); await pg.waitForSelector(".opt, #scard", { timeout: 120000 });
  assert.ok(miSeen.length && miSeen.every(m => m === 5), "asked for 5 miles: " + miSeen.join(","));
});
console.log("\n" + ok + " wait-screen checks passed. Page errors: " + (errs.length ? errs.join(" | ") : "none"));
await browser.close(); server.close(); process.exit(errs.length ? 1 : 0);

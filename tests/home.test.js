// One-screen home in order (who → what → how → how far → where → Start), cook it, delivery, learning: node tests/home.test.js
import assert from "node:assert/strict";
import { createRequire } from "node:module";
const require = createRequire(import.meta.url);
const { chromium } = require("/opt/node22/lib/node_modules/playwright");
process.env.MOCK = "1"; process.env.DB_FILE = ":memory:"; process.env.FREE_PICKS_PER_DAY = "50";
const { start } = await import("../dev/server.js");
const server = await start(8789); const B = "http://localhost:8789";
const browser = await chromium.launch({ executablePath: "/usr/bin/google-chrome", args: ["--no-sandbox"] });
const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, geolocation: { latitude: 38.6207, longitude: -75.1514 }, permissions: ["geolocation"], timezoneId: "America/New_York" });
const pg = await ctx.newPage(); const errs = [], api = [];
pg.on("pageerror", e => errs.push(e.message)); pg.on("request", r => { const u = r.url(); if (u.includes("/api/")) api.push(u.replace(B, "")); });
await pg.clock.install({ time: new Date("2026-12-11T18:15:00-05:00") }); await pg.clock.resume();
await pg.route("**/fonts.googleapis.com/**", r => r.abort());
let ok = 0; const t = async (n, fn) => { await fn(); ok++; console.log("  ✓ " + n); };
async function play(until) {
  const titles = [];
  for (let i = 0; i < 60; i++) {
    await pg.waitForTimeout(250);
    if (await pg.$(until)) return titles;
    titles.push(await pg.textContent(".qt").catch(() => ""));
    if (await pg.$("#fps")) { await pg.click("#fps"); continue; }
    if (await pg.$("#scard")) { await (await pg.$$(".side"))[i % 2].click(); continue; }
    if (await pg.$(".dcard")) { await (await pg.$$(".dcard"))[0].click(); continue; }
    const o = await pg.$$(".opt"); if (o.length) { await o[Math.min(1, o.length - 1)].click(); const nx = await pg.$("#next"); if (nx) await nx.click(); }
  }
  throw new Error("never reached " + until + ": " + titles.join(" | "));
}
const steps = () => pg.$$eval(".hstep", h => h.map(x => x.textContent.replace(/^\d+/, "").trim()));

await t("sign in: one screen, in order, starting at 5 miles and My location", async () => {
  await pg.goto(B); await pg.waitForSelector("#signf"); await pg.fill("#em", "home@example.com"); await pg.fill("#pw", "pizza123");
  await pg.click("#signf button"); await pg.waitForSelector("#locf");
  assert.deepEqual(await steps(), ["Who’s eating?", "What do you want?", "How are you getting it?", "How far?", "Where are you?"]);
  assert.equal(await pg.getAttribute('.seg.far [data-mi="5"]', "aria-pressed"), "true");
  assert.equal(await pg.getAttribute('[data-mode="mind"]', "aria-pressed"), "true");
  assert.equal(await pg.getAttribute('[data-how="dine"]', "aria-pressed"), "true");
  assert.equal(await pg.getAttribute("#useme", "aria-pressed"), "true");
  // nothing starts until Start
  api.length = 0; await pg.click('[data-mode="surp"]'); await pg.click('[data-how="take"]'); await pg.click("#useme"); await pg.waitForTimeout(400);
  assert.ok(!api.some(u => u.includes("/api/nearby")), "choices don't start anything: " + api.join(","));
  assert.match(await pg.textContent("#go"), /Surprise me/);
  await pg.click('[data-mode="mind"]'); await pg.click('[data-how="dine"]');
});
await t("a dine-in game never asks 'How do you want to get it?'", async () => {
  await pg.click("#go"); const titles = await play(".wn");
  assert.ok(!titles.some(x => /get it\?/.test(x)), titles.join(" | "));
  assert.ok(!titles.some(x => /body feeling/.test(x)), "no body check when answers are landing");
  assert.ok(api.some(u => /\/api\/nearby\?.*mi=5/.test(u)), "loaded 5 miles");
});
await t("keep saying Neither and it asks how your body feels (once)", async () => {
  await pg.goto(B); await pg.waitForSelector("#locf"); await pg.click('[data-how="dine"]'); await pg.click("#go");
  let seen = false;
  for (let i = 0; i < 40 && !seen; i++) {
    await pg.waitForTimeout(250);
    const qt = await pg.textContent(".qt").catch(() => "");
    if (/body feeling/.test(qt)) { seen = true; break; }
    if (await pg.$("#fps")) { await pg.click("#fps"); continue; }
    if (await pg.$("#neither")) { await pg.click("#neither"); continue; }
    const o = await pg.$$(".opt"); if (o.length) { await o[Math.min(1, o.length - 1)].click(); const nx = await pg.$("#next"); if (nx) await nx.click(); }
  }
  assert.ok(seen, "body question shows up after Neither, Neither");
  const opts = await pg.$$eval(".opt", b => b.map(x => x.textContent));
  for (const w of ["Stressed", "Tired", "Bummy", "Gross", "Happy / celebrating", "Hangry", "Hungover", "Just fine"]) assert.ok(opts.some(o => o.includes(w)), "has " + w + ": " + opts.join(","));
  assert.ok(!opts.some(o => /Period/.test(o)), "period choice only when that switch is on");
  await pg.click('.opt:has-text("Hangry")'); const nx = await pg.$("#next"); if (nx) await nx.click();
  const titles = await play(".wn"); assert.ok(!titles.some(x => /body feeling/.test(x)), "asked only once");
});
await t("Cook it hides How far and Where, needs no location, and gives a recipe", async () => {
  await pg.goto(B); await pg.waitForSelector("#locf"); await pg.click('[data-how="cook"]');
  assert.deepEqual(await steps(), ["Who’s eating?", "What do you want?", "How are you getting it?"]);
  assert.ok(!(await pg.$("#loc")) && !(await pg.$(".seg.far")));
  api.length = 0; await pg.click("#go"); await play(".wn");
  assert.ok(!api.some(u => u.includes("/api/nearby") || u.includes("/api/details")), "no area or Google lookups: " + api.join(","));
  assert.match(await pg.textContent("#app"), /In your kitchen/);
});
await t("Friends hides Surprise me and Cook it", async () => {
  await pg.goto(B); await pg.waitForSelector("#locf"); await pg.click('.segb[data-who="group"]');
  assert.ok(!(await pg.$('[data-mode="surp"]')) && !(await pg.$('[data-how="cook"]')));
  assert.equal(await pg.getAttribute('[data-how="dine"]', "aria-pressed"), "true", "falls back to dine in");
  await pg.click('.segb[data-who="solo"]');
});
await t("Delivery: no How far, only places that deliver, with DoorDash and Uber Eats links", async () => {
  await pg.click('[data-how="deliv"]'); assert.deepEqual(await steps(), ["Who’s eating?", "What do you want?", "How are you getting it?", "Skip any?", "Where are you?"]);
  await pg.click("#go"); await play(".wn");
  const app = await pg.textContent("#app");
  assert.match(app, /DoorDash/); assert.match(app, /Uber Eats/); assert.match(app, /🛵 Delivers/);
  const rest = (await pg.textContent(".wn + .wr, .wr").catch(() => "")) || app;
  const m = app.match(/at ([^\n]+?)(?:Did I|$)/); assert.ok(m, "names the place");
  const name = m[1].replace(/\s*\(.*$/, "").trim();
  assert.notEqual(name.length % 3, 0, "mock: places whose name length is a multiple of 3 don't deliver: " + name);
});
await t("it learns from taps and from 'Yes! That's it'", async () => {
  await pg.goto(B); await pg.waitForSelector("#locf"); await pg.click('[data-how="dine"]');
  await pg.evaluate(() => window.CRAVINGS_T.setTags({}));
  await pg.click("#go"); await play(".wn");
  const afterTaps = await pg.evaluate(() => window.CRAVINGS_T.tags());
  assert.ok(Object.keys(afterTaps).length >= 2, "taps teach something: " + JSON.stringify(afterTaps));
  if (await pg.$("#mindy")) {
    await pg.click("#mindy"); await pg.waitForTimeout(300);
    const picks = await pg.evaluate(() => window.CRAVINGS_T.picks()); assert.equal(picks.length, 1, "the pick is remembered");
    const after = await pg.evaluate(() => window.CRAVINGS_T.tags());
    assert.ok(Object.keys(after).some(k => (after[k] || 0) > (afterTaps[k] || 0)), "yes boosts the dish's tags");
  }
});
await t("choices are remembered for next time", async () => {
  await pg.goto(B); await pg.waitForSelector("#locf");
  assert.equal(await pg.getAttribute('[data-how="dine"]', "aria-pressed"), "true");
  await pg.click('.seg.far [data-mi="10"]'); await pg.fill("#loc", "Lewes, DE"); await pg.click('[data-how="take"]');
  assert.equal(await pg.inputValue("#loc"), "Lewes, DE", "typing survives changing other options");
  await pg.waitForTimeout(1000); await pg.goto(B); await pg.waitForSelector("#locf");
  assert.equal(await pg.getAttribute('[data-how="take"]', "aria-pressed"), "true");
  await pg.waitForSelector('.seg.far [data-mi="10"][aria-pressed="true"]', { timeout: 8000 }); // the saved profile can arrive a moment after the first draw
});
console.log("\n" + ok + " home checks passed. Page errors: " + (errs.length ? errs.join(" | ") : "none"));
await browser.close(); server.close(); process.exit(errs.length ? 1 : 0);

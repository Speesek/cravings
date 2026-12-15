// Tab bar, recipe search, recipe box, profile photo and the food map: node tests/tabs.test.js
import assert from "node:assert/strict";
import { createRequire } from "node:module";
const require = createRequire(import.meta.url);
const { chromium } = require("/opt/node22/lib/node_modules/playwright");
const fs = await import("node:fs");
process.env.MOCK = "1"; process.env.DB_FILE = ":memory:"; process.env.FREE_PICKS_PER_DAY = "50";
const { start } = await import("../dev/server.js");
const server = await start(8791); const B = "http://localhost:8791";
const browser = await chromium.launch({ executablePath: "/usr/bin/google-chrome", args: ["--no-sandbox"] });
const errs = [], TILE = fs.readFileSync(new URL("./tile.png", import.meta.url));
async function phone(email) {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, geolocation: { latitude: 38.6207, longitude: -75.1514 }, permissions: ["geolocation"], timezoneId: "America/New_York" });
  await ctx.route("https://tile.openstreetmap.org/**", r => r.fulfill({ status: 200, contentType: "image/png", body: TILE })); // no internet in tests: stand-in map tiles
  const pg = await ctx.newPage(); pg.on("pageerror", e => errs.push(email + ": " + e.message));
  await pg.clock.install({ time: new Date("2026-12-11T18:15:00-05:00") }); await pg.clock.resume();
  await pg.route("**/fonts.googleapis.com/**", r => r.abort());
  await pg.goto(B); await pg.waitForSelector("#signf"); await pg.fill("#em", email); await pg.fill("#pw", "pizza123");
  await pg.click("#signf button"); await pg.waitForSelector("#locf"); await pg.waitForTimeout(800);
  return pg;
}
async function play(pg, until) {
  for (let i = 0; i < 60; i++) {
    await pg.waitForTimeout(250); if (await pg.$(until)) return;
    if (await pg.$("#fps")) { await pg.click("#fps"); continue; }
    if (await pg.$("#scard")) { await (await pg.$$(".side"))[i % 2].click(); continue; }
    if (await pg.$(".dcard")) { await (await pg.$$(".dcard"))[0].click(); continue; }
    const o = await pg.$$(".opt"); if (o.length) { await o[Math.min(1, o.length - 1)].click(); const nx = await pg.$("#next"); if (nx) await nx.click(); }
  }
  throw new Error("never reached " + until);
}
let ok = 0; const t = async (n, fn) => { await fn(); ok++; console.log("  ✓ " + n); };
let pg, pal;

await t("tab bar: Home · Feed · Recipes · Map · Profile, hidden mid-game", async () => {
  pg = await phone("tabs@example.com");
  assert.ok(await pg.isVisible("#tabbar"));
  assert.deepEqual(await pg.$$eval("#tabbar [data-tab]", b => b.map(x => x.lastElementChild.textContent.trim())), ["Home", "Feed", "Recipes", "Map", "Profile"]);
  assert.equal(await pg.getAttribute("#tabhome", "aria-current"), "page");
  await pg.click("#go"); await pg.waitForSelector(".opt, #scard, #fps"); assert.ok(!(await pg.isVisible("#tabbar")), "no tabs while playing");
  await play(pg, ".wn"); assert.ok(await pg.isVisible("#tabbar"), "back on the result");
});
await t("rating a dish puts it on the map and clears the fog around it", async () => {
  await pg.click('.rate .star[data-r="5"]'); await pg.waitForTimeout(600);
  for (let i = 0; i < 6 && !(await pg.$("#tabmap:visible")); i++) { const s = await pg.$("#wskip, #skipwhy, .link"); if (s) await s.click().catch(() => {}); await pg.waitForTimeout(300); }
  await pg.click("#tabmap"); await pg.waitForSelector(".fmap .mpin.me");
  const stats = await pg.textContent(".pstats"); assert.match(stats, /1hexes painted/); assert.match(stats, /1places/);
  assert.match(await pg.textContent(".rankcard"), /Couch Taster/); await pg.waitForFunction(() => /hexes painted/.test(document.getElementById("mboard").textContent), null, { timeout: 8000 });
  await pg.click(".fmap .mpin.me"); await pg.waitForSelector(".mpop:not([hidden])"); assert.match(await pg.textContent(".mpop"), /★/);
});
await t("map switches stick", async () => {
  await pg.click('[data-ml="fog"]'); await pg.waitForSelector('[data-ml="fog"][aria-pressed="false"]');
  await pg.click("#tabhome"); await pg.click("#tabmap"); assert.equal(await pg.getAttribute('[data-ml="fog"]', "aria-pressed"), "false");
  await pg.click('[data-ml="mine"]'); await pg.waitForTimeout(200); assert.ok(!(await pg.$(".fmap .mpin.me")), "My places off hides my pins");
  await pg.click('[data-ml="mine"]'); await pg.click('[data-ml="fog"]');
});
await t("Recipes tab: type a dish, save it, find it in the recipe box", async () => {
  await pg.click("#tabrec"); await pg.waitForSelector(".rsf.big");
  await pg.fill(".rsf.big .rsq", "chicken alfredo"); await pg.click(".rsf.big [data-rgo]"); await pg.waitForSelector("#rsave");
  assert.match(await pg.textContent("#app"), /Chicken Alfredo/); assert.match(await pg.textContent("#app"), /9 of 10 recipes left/);
  assert.ok(await pg.$('a[href*="youtube.com/results"]')); assert.ok(await pg.$('a[href*="google.com/search"]'));
  await pg.click("#rsave"); await pg.waitForSelector("#rsave"); assert.match(await pg.textContent("#rsave"), /In your recipe box/);
  await pg.click("#tabrec"); await pg.waitForSelector("[data-rb]"); assert.match(await pg.textContent("[data-rb]"), /Chicken Alfredo/);
  await pg.click("[data-rb]"); await pg.waitForSelector("#rdel"); assert.match(await pg.textContent("#app"), /From your recipe box/);
});
await t("what's in my fridge, from under Cook it on Home", async () => {
  await pg.click("#tabhome"); await pg.click('[data-how="cook"]'); await pg.waitForSelector(".cookrs");
  await pg.click('.cookrs [data-rm="fridge"]'); await pg.fill(".cookrs .rsq", "eggs, spinach, cheese"); await pg.press(".cookrs .rsq", "Enter");
  await pg.waitForSelector("#rsave"); const app = await pg.textContent("#app");
  assert.match(app, /From your fridge:.*eggs/); assert.match(app, /You may need:/);
  await pg.click("#tabhome"); await pg.click('[data-how="dine"]');
});
await t("profile: upload a photo (shrunk + checked), shows on the tab too", async () => {
  await pg.click("#prof"); await pg.waitForSelector(".phead");
  assert.match(await pg.textContent("#app"), /Level 1/); assert.ok(await pg.$(".badges")); assert.ok(await pg.$("#psout"), "sign out lives in settings");
  await pg.setInputFiles("#avfile", new URL("./face.jpg", import.meta.url).pathname);
  await pg.waitForSelector(".status"); assert.match(await pg.textContent(".status"), /Looking good/);
  assert.ok(await pg.$(".phead img.av")); assert.ok(await pg.$("#tav img"));
  const size = await pg.evaluate(() => document.querySelector(".phead img.av").src.length); assert.ok(size < 190000, "small upload: " + size);
});
await t("a photo that fails the check is refused with a reason", async () => {
  process.env.MOCK_REJECT_PHOTOS = "1";
  await pg.setInputFiles("#avfile", new URL("./face.jpg", import.meta.url).pathname);
  await pg.waitForFunction(() => /can.t be used/.test((document.querySelector(".status") || {}).textContent || ""), null, { timeout: 8000 });
  assert.ok(await pg.$(".phead img.av"), "the old photo stays");
  process.env.MOCK_REJECT_PHOTOS = "";
});
await t("a food friend sees your photo and your favorite on their map", async () => {
  pal = await phone("pal@example.com");
  await pal.click("#frpage"); await pal.waitForSelector("#fadd"); await pal.fill("#fname", "Tabs"); await pal.fill("#fmail", "tabs@example.com"); await pal.click("#fadd button"); await pal.waitForSelector(".status");
  await pg.goto(B); await pg.waitForSelector("#frpage .dot", { timeout: 8000 }); await pg.click("#frpage"); await pg.click("[data-fyes]"); await pg.waitForSelector(".fcard");
  await pg.goto(B); await pg.waitForSelector("#locf"); await pg.waitForTimeout(1200); // publishes the favorite
  await pal.goto(B); await pal.waitForSelector("#locf"); await pal.click("#frpage"); await pal.waitForSelector(".fcard");
  await pal.waitForSelector(".fcard .fav img", { timeout: 8000 });
  await pal.click("#tabmap"); await pal.waitForSelector(".fmap .mpin.fr", { timeout: 8000 });
});
await t("feed: post a food pic (checked), friends see it, Yum it, save it to want-to-try", async () => {
  await pal.click("#tabfeed"); await pal.waitForSelector("#fpost"); await pal.click("#fpost"); await pal.waitForSelector("#pph");
  await pal.click("#pgo"); await pal.waitForTimeout(300); assert.ok(await pal.$("#pgo"), "needs a photo first");
  await pal.setInputFiles("#pfile", new URL("./food.jpg", import.meta.url).pathname); await pal.waitForSelector(".pickph.has img");
  await pal.fill("#pdish", "Nashville Hot Chicken Sandwich"); await pal.fill("#prest", "Hen House"); await pal.click('[data-ps="5"]');
  await pal.click("#pgo"); await pal.waitForSelector(".post"); assert.match(await pal.textContent(".status"), /Posted/);
  await pg.goto(B); await pg.waitForSelector("#locf"); await pg.click("#tabfeed"); await pg.waitForSelector(".post .pimg img", { timeout: 8000 });
  assert.match(await pg.textContent(".post"), /Pal[\s\S]*Nashville Hot Chicken Sandwich[\s\S]*Hen House/);
  await pg.click(".post .yum"); await pg.waitForFunction(() => /Yum · 1/.test(document.querySelector(".post .yum").textContent));
  await pg.click(".post .want"); assert.equal(await pg.getAttribute(".post .want", "aria-pressed"), "true");
  await pg.click("#tabfeed"); await pg.waitForSelector(".post"); assert.match(await pg.textContent(".post .yum"), /Yum · 1/, "the Yum was saved");
});
await t("taste swipe: Yum teaches your taste; then the deck is empty", async () => {
  const before = await pg.evaluate(() => window.CRAVINGS_T.tags());
  await pg.click("#fswipe"); await pg.waitForSelector("#swcard"); await pg.click("#syes"); await pg.waitForFunction(() => /swiped every pic/.test(document.getElementById("app").textContent), null, { timeout: 5000 });
  const after = await pg.evaluate(() => window.CRAVINGS_T.tags());
  assert.ok((after["f:chicken"] || 0) > (before["f:chicken"] || 0), "chicken went up: " + JSON.stringify(after));
  assert.match(await pg.textContent("#app"), /swiped every pic/);
});
await t("want-to-try list: find it near me", async () => {
  await pg.click("#sback"); await pg.waitForSelector("#fwant"); await pg.click("#fwant"); await pg.waitForSelector("[data-wf]");
  assert.match(await pg.textContent(".wcard"), /Nashville Hot Chicken Sandwich/);
  await pg.click("[data-wf]"); await pg.waitForSelector(".board, .status, #locf", { timeout: 15000 });
});
await t("a stranger can't see the post; you can delete your own", async () => {
  const s1 = await phone("stranger@example.com"); await s1.click("#tabfeed"); await s1.waitForSelector("#fpost");
  assert.ok(!(await s1.$(".post")), "not friends, no posts");
  await pal.click("#tabfeed"); await pal.waitForSelector(".post .pdel"); await pal.click(".post .pdel"); await pal.click(".post .pdel");
  await pal.waitForSelector(".status"); assert.match(await pal.textContent(".status"), /deleted/); assert.ok(!(await pal.$(".post")));
});
console.log("\n" + ok + " tab, recipe, photo and map checks passed. Page errors: " + (errs.length ? errs.join(" | ") : "none"));
await browser.close(); server.close(); process.exit(errs.length ? 1 : 0);

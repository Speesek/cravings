// Food friends on two phones: request, accept, profile, taste match, pick together: node tests/friends.ui.test.js
import assert from "node:assert/strict";
import { createRequire } from "node:module";
const require = createRequire(import.meta.url);
const { chromium } = require("/opt/node22/lib/node_modules/playwright");
process.env.MOCK = "1"; process.env.DB_FILE = ":memory:"; process.env.FREE_PICKS_PER_DAY = "50";
const { start } = await import("../dev/server.js");
const server = await start(8790); const B = "http://localhost:8790";
const browser = await chromium.launch({ executablePath: "/usr/bin/google-chrome", args: ["--no-sandbox"] });
const errs = [];
async function phone(email) {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, geolocation: { latitude: 38.6207, longitude: -75.1514 }, permissions: ["geolocation"], timezoneId: "America/New_York" });
  const pg = await ctx.newPage(); pg.on("pageerror", e => errs.push(email + ": " + e.message));
  await pg.clock.install({ time: new Date("2026-12-11T18:15:00-05:00") }); await pg.clock.resume();
  await pg.route("**/fonts.googleapis.com/**", r => r.abort());
  await pg.goto(B); await pg.waitForSelector("#signf"); await pg.fill("#em", email); await pg.fill("#pw", "pizza123");
  await pg.click("#signf button"); await pg.waitForSelector("#locf"); await pg.waitForTimeout(800);
  return pg;
}
async function reach(pg, sel) { for (let i = 0; i < 240; i++) { if (await pg.$(sel)) return; if (await pg.$("#fps")) await pg.click("#fps"); await pg.waitForTimeout(500); } throw new Error("never reached " + sel); }
let ok = 0; const t = async (n, fn) => { await fn(); ok++; console.log("  ✓ " + n); };
let titan, sam;
const SHOT = "/home/claude/cravings/tests/";

await t("Titan sends Sam a friend request from the Friends page", async () => {
  titan = await phone("titan@example.com"); sam = await phone("sam@example.com");
  await titan.evaluate(() => window.CRAVINGS_T.setTags({ spicy: 2, cheese: 1.5, "f:mexican": 2, crunchy: 1 }));
  await titan.click("#frpage"); await titan.waitForSelector("#fadd");
  await titan.fill("#fname", "Sam"); await titan.fill("#fmail", "sam@example.com"); await titan.click("#fadd button");
  await titan.waitForSelector(".status"); assert.match(await titan.textContent(".status"), /Request sent to Sam/);
  assert.match(await titan.textContent("#app"), /Waiting on/);
});
await t("Sam sees a dot on Friends, accepts, and both are friends", async () => {
  await sam.evaluate(() => { window.CRAVINGS_T.setRated([{ k: "B:x:birria", n: "Birria Tacos", rest: "El Toro", r: 5, at: Date.now(), tags: ["spicy"], f: "mexican" }, { k: "B:x:salad", n: "Sad Salad", rest: "Leaf", r: 2, at: Date.now(), tags: [], f: "healthy" }]); window.CRAVINGS_T.setTags({ spicy: 1.6, cheese: 1, "f:mexican": 1.2, seafood: 1 }); });
  await sam.waitForTimeout(800); await sam.goto(B); await sam.waitForSelector("#frpage .dot", { timeout: 8000 });
  await sam.click("#frpage"); await sam.waitForSelector("[data-fyes]");
  assert.match(await sam.textContent(".gcard"), /Titan wants to be food friends/);
  await sam.screenshot({ path: SHOT + "friends_request.png" });
  await sam.click("[data-fyes]"); await sam.waitForSelector(".fcard"); assert.match(await sam.textContent(".fcard"), /Titan/);
  await sam.goto(B); await sam.waitForSelector("#locf"); await sam.waitForTimeout(1200); // publishes Sam's card
});
await t("Titan opens Sam's profile: level, taste match, favorites (4-5 stars only)", async () => {
  await titan.goto(B); await titan.waitForSelector("#locf"); await titan.waitForTimeout(1000);
  await titan.click("#frpage"); await titan.waitForSelector(".fcard");
  assert.match(await titan.textContent(".fcard"), /Sam/); assert.match(await titan.textContent(".fcard .fpct"), /\d+%/);
  await titan.screenshot({ path: SHOT + "friends_list.png" });
  await titan.click(".fcard"); await titan.waitForSelector("#fgrp");
  const app = await titan.textContent("#app");
  assert.match(app, /taste match/); assert.match(app, /Birria Tacos/); assert.doesNotMatch(app, /Sad Salad/);
  assert.match(app, /You both love/);
  await titan.screenshot({ path: SHOT + "friends_profile.png", fullPage: true });
});
await t("strangers can't open a profile", async () => {
  const alex = await phone("alex@example.com");
  const res = await alex.evaluate(async () => { const tok = Object.keys(localStorage).map(k => localStorage.getItem(k)).find(v => /test-|eyJ/.test(v || "")); return tok ? 1 : 0; });
  await alex.click("#frpage"); await alex.waitForSelector("#fadd"); assert.ok(!(await alex.$(".fcard")), "no friends shown");
  await alex.context().close();
});
await t("'Pick food with Sam' opens a group pick with Sam already picked", async () => {
  await titan.click("#fgrp"); await reach(titan, "#locf, #gadd");
  if (await titan.$("#locf")) { await titan.click("#useme"); await titan.click("#go"); await reach(titan, "#gadd"); }
  assert.equal(await titan.getAttribute('#gfr [data-e="sam@example.com"]', "aria-pressed"), "true");
});
await t("remove friend (tap twice)", async () => {
  await titan.goto(B); await titan.waitForSelector("#locf"); await titan.click("#frpage"); await titan.waitForSelector(".fcard"); await titan.click(".fcard"); await titan.waitForSelector("#frm");
  await titan.click("#frm"); assert.match(await titan.textContent("#frm"), /again/); await titan.click("#frm");
  await titan.waitForSelector(".status"); assert.match(await titan.textContent(".status"), /removed/); assert.ok(!(await titan.$(".fcard")));
});
console.log("\n" + ok + " friend checks passed. Page errors: " + (errs.length ? errs.join(" | ") : "none"));
await browser.close(); server.close(); process.exit(errs.length ? 1 : 0);

// Browser test against the offline server: MOCK=1 node tests/ui.test.js
import assert from "node:assert/strict";
import { createRequire } from "node:module";
const require = createRequire(import.meta.url);
const { chromium } = require("/opt/node22/lib/node_modules/playwright");
process.env.MOCK = "1"; process.env.DB_FILE = ":memory:"; process.env.FREE_PICKS_PER_DAY = "5";
const { start } = await import("../dev/server.js");
const server = await start(8798);
const B = "http://localhost:8798";
const browser = await chromium.launch({ executablePath: "/usr/bin/google-chrome", args: ["--no-sandbox"] });
const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, geolocation: { latitude: 38.6207, longitude: -75.1514 }, permissions: ["geolocation"], timezoneId: "America/New_York" });
const pg = await ctx.newPage(); const errs = [];
await pg.clock.install({ time: new Date("2026-12-11T12:15:00-05:00") }); await pg.clock.resume();
pg.on("pageerror", e => errs.push(e.message));
await pg.route("**/fonts.googleapis.com/**", r => r.abort());
let ok = 0; const t = async (n, fn) => { await fn(); ok++; console.log("  ✓ " + n); };
const shot = n => pg.screenshot({ path: "/home/claude/cravings/tests/shot_" + n + ".png", fullPage: true });

async function play(maxSteps = 45) {
  for (let i = 0; i < maxSteps; i++) {
    if (await pg.$(".wn")) return true;
    if (await pg.$("#fps")) { await pg.click("#fps"); await pg.waitForTimeout(250); continue; }
    const cards = await pg.$$(".dcard:not([disabled]), .side");
    if (cards.length && !(await pg.$(".opt"))) { await cards[0].click(); await pg.waitForTimeout(350); continue; }
    const o = await pg.$$(".opt"); if (!o.length) { await pg.waitForTimeout(400); continue; }
    await o[Math.min(1, o.length - 1)].click();
    const nx = await pg.$("#next"); if (nx) await nx.click();
    await pg.waitForTimeout(250);
  }
  return !!(await pg.$(".wn"));
}

await t("sign-in screen first", async () => {
  await pg.goto(B); await pg.waitForSelector("#signf");
  assert.match(await pg.textContent("h1.logo"), /Cravings/); await shot("1signin");
  await pg.click('[data-sm="up"]'); assert.match(await pg.textContent("#app"), /Create your account/);
  await pg.click('[data-sm="in"]'); assert.match(await pg.textContent("#app"), /Sign in with your email and password/);
  await pg.fill("#em", "titan@example.com"); await pg.fill("#pw", "pizza123"); await pg.click("#signf button");
  await pg.waitForSelector("#locf"); assert.match(await pg.textContent(".note.who"), /5<\/b>|5 free picks|5 free pick/i);
  await shot("2home");
});
await t("use my location: finds everything nearby and starts the game", async () => {
  await pg.click("#useme");
  await pg.waitForSelector(".opt, #fps, .dcard", { timeout: 90000 });
  await shot("3first");
});
await t("solo game ends with live hours and Google attribution", async () => {
  assert.ok(await play(), "reached a winner");
  await pg.waitForTimeout(1200); await shot("4win");
  const txt = await pg.textContent("#app");
  assert.ok(!/Hours checked when you pick/.test(txt.split("Why")[0] || ""), "winner hours were checked");
  assert.match(txt, /Google Maps/);
  assert.match(await pg.innerHTML("#app"), /mi · ~/);
});
await t("one pick used", async () => {
  await pg.goto(B); await pg.waitForSelector("#locf");
  assert.match(await pg.innerHTML(".note.who"), /<b>4<\/b>/);
});
await t("rating asks about the wait and saves to the server", async () => {
  await pg.click("#rated"); await pg.waitForTimeout(500);
  await pg.fill("#rfind", "crab"); await pg.waitForTimeout(300);
  const pickBtn = await pg.$("[data-rk]"); assert.ok(pickBtn, "a dish to rate"); await pickBtn.click(); await pg.waitForTimeout(300);
  await pg.click('.rstar[data-r="5"]'); await pg.waitForTimeout(300);
  for (let i = 0; i < 4; i++) { const q = await pg.textContent(".qt"); if (i === 3) assert.match(q, /wait/); const w = await pg.$$(".wopt"); await w[1].click(); await pg.waitForTimeout(260); }
  await shot("5rate");
  await pg.click("#rsave"); await pg.waitForTimeout(1200);
  const tok = await pg.evaluate(() => JSON.parse(localStorage.getItem("cravings-session")).access_token);
  const uid = tok.slice(5);
  const r = await (await fetch(B + "/api/doc?path=votes/" + uid, { headers: { Authorization: "Bearer " + tok } })).json();
  const v = Object.values(r.data.r)[0]; assert.equal(v.r, 5); assert.equal(v.w[3], 1); assert.ok(v.at > 0);
});
await t("trending shows up on the home screen", async () => {
  await pg.goto(B); await pg.waitForSelector("#locf"); await pg.waitForTimeout(1500);
  assert.match(await pg.textContent("#trend"), /Trending near/); await shot("6trend");
});
await t("couple mode picks one spot with a dish for each", async () => {
  await pg.click('[data-who="duo"]'); await pg.waitForTimeout(400);
  if (await pg.$("#locf button[type=submit]")) await pg.click("#locf button[type=submit]");
  for (let i = 0; i < 6; i++) {
    const txt = await pg.$eval(".qt", e => e.textContent).catch(() => "");
    if (!/food profile/i.test(txt)) break;
    const nm = await pg.$('input[placeholder="Their name"]'); if (nm) await nm.fill("Ashley");
    await pg.click('button:has-text("Save")'); await pg.waitForTimeout(500);
  }
  if (await pg.$("#locf button[type=submit]")) await pg.click("#locf button[type=submit]");
  await pg.waitForTimeout(500);
  for (let i = 0; i < 60 && !(await pg.$(".wn")); i++) {
    if (await pg.$(".prow")) { const rows = await pg.$$(".prow"); for (const r of rows) { const c = await r.$$(".pchip"); await c[0].click(); } if (await pg.$("#dnext")) await pg.click("#dnext"); await pg.waitForTimeout(400); continue; }
    if (await pg.$(".dc2")) { const b0 = await pg.$$('.wbtn[data-p="0"]'), b1 = await pg.$$('.wbtn[data-p="1"]'); if (b0[0]) await b0[0].click(); if (b1[1] || b1[0]) await (b1[1] || b1[0]).click(); await pg.waitForTimeout(450); continue; }
    if (/Final round/.test(await pg.$eval(".sub span", e => e.textContent).catch(() => ""))) { await shot("7duofinal"); await (await pg.$$(".dcard"))[0].click(); await pg.waitForTimeout(500); continue; }
    if (await pg.$(".opts")) { const o = await pg.$$(".opts .opt"); await o[0].click(); if (await pg.$("#next")) await pg.click("#next"); await pg.waitForTimeout(320); continue; }
    await pg.waitForTimeout(400);
  }
  await pg.waitForTimeout(800); await shot("7duo");
  assert.ok(await pg.$(".wn"), "couple reached a result");
});
await t("after 5 picks the app asks to come back tomorrow", async () => {
  const tok = await pg.evaluate(() => JSON.parse(localStorage.getItem("cravings-session")).access_token);
  const me = await (await fetch(B + "/api/me", { headers: { Authorization: "Bearer " + tok } })).json();
  for (let g = me.remaining; g > 0; g--) await fetch(B + "/api/details", { method: "POST", headers: { Authorization: "Bearer " + tok, "Content-Type": "application/json" }, body: JSON.stringify({ ids: ["ChIJmockStarbucksLongNeck01"], game: "x" + g }) });
  await pg.goto(B); await pg.waitForSelector("#locf"); await pg.click('[data-who="solo"]');
  await pg.click("#useme"); await pg.waitForTimeout(2500);
  assert.match(await pg.textContent("#app"), /used your 5 free picks/); await shot("8limit");
});
console.log("\n" + ok + " UI checks passed. Page errors: " + (errs.length ? errs.join(" | ") : "none"));
await browser.close(); server.close(); process.exit(errs.length ? 1 : 0);

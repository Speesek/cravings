// The question game: this, that, or neither. node tests/game.test.js
import assert from "node:assert/strict";
import { createRequire } from "node:module";
const require = createRequire(import.meta.url);
const { chromium } = require("/opt/node22/lib/node_modules/playwright");
process.env.MOCK = "1"; process.env.DB_FILE = ":memory:"; process.env.FREE_PICKS_PER_DAY = "50";
const { start } = await import("../dev/server.js");
const server = await start(8796);
const B = "http://localhost:8796";
const browser = await chromium.launch({ executablePath: "/usr/bin/google-chrome", args: ["--no-sandbox"] });
const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, geolocation: { latitude: 38.6207, longitude: -75.1514 }, permissions: ["geolocation"], timezoneId: "America/New_York" });
const pg = await ctx.newPage(); const errs = [];
await pg.clock.install({ time: new Date("2026-12-11T12:15:00-05:00") }); await pg.clock.resume();
pg.on("pageerror", e => errs.push(e.message));
await pg.route("**/fonts.googleapis.com/**", r => r.abort());
let ok = 0; const t = async (n, fn) => { await fn(); ok++; console.log("  ✓ " + n); };
const screen = () => pg.evaluate(() => ({
  pair: !!document.querySelector("#scard"), g: document.querySelector("#scard") && document.querySelector("#scard").dataset.g,
  title: (document.querySelector(".qt") || {}).textContent || "", opts: document.querySelectorAll(".opt").length,
  duel: !!document.querySelector(".dcard"), win: !!document.querySelector(".wn"), neither: !!document.querySelector("#neither"),
  multi: /Pick as many|Pick all|Pick any/.test(document.body.textContent) }));
async function newGame() { await pg.goto(B); await pg.waitForSelector("#locf"); await pg.click("#useme"); await pg.click("#go"); await pg.waitForSelector(".opt, #scard, .dcard", { timeout: 90000 }); }
async function tapSetup(s) { if (await pg.$("#fps")) { await pg.click("#fps"); return false; } const o = await pg.$$(".opt"); await o[Math.min(1, o.length - 1)].click(); const nx = await pg.$("#next"); if (nx) await nx.click(); return true; }

await t("sign in", async () => {
  await pg.goto(B); await pg.waitForSelector("#signf"); await pg.fill("#em", "pairs@example.com"); await pg.fill("#pw", "pizza123");
  await pg.click("#signf button"); await pg.waitForSelector("#locf");
});
await t("after the setup taps, every question is a pair with Neither (no pick-many lists)", async () => {
  await newGame(); let taps = 0, pairs = 0, s; const seen = [];
  for (let i = 0; i < 25; i++) {
    await pg.waitForTimeout(300); s = await screen(); if (s.win) break;
    if (s.pair) { assert.ok(s.neither, "Neither on " + s.title); if (!pairs) await pg.screenshot({ path: "/home/claude/cravings/tests/shot_pair.png", fullPage: true }); pairs++; await (await pg.$$(".side"))[0].click(); taps++; continue; }
    if (s.duel) { await (await pg.$$(".dcard"))[0].click(); taps++; continue; }
    if (s.opts) { seen.push(s.title); assert.ok(taps < 4 || !s.multi, "list question late in the game: " + s.title + " after " + seen.join(" | ")); if (await tapSetup(s)) taps++; continue; }
  }
  assert.ok(s.win, "reached a pick"); assert.ok(pairs >= 3, "pairs " + pairs);
  assert.ok(taps <= 11, "taps " + taps); console.log("    taps this game: " + taps + " (" + pairs + " pairs)");
});
await t("Neither rules both out and shows a new pair on the same topic", async () => {
  await newGame(); let s, hit = 0; const log = [];
  for (let i = 0; i < 25 && hit < 1; i++) {
    await pg.waitForTimeout(300); s = await screen(); if (s.win) break;
    if (s.pair) {
      const g = s.g, title = s.title; await pg.click("#neither"); await pg.waitForTimeout(400); log.push(title + " [" + g + "] → Neither");
      const n = await screen();
      if (!hit && ["kind", "feel", "protein", "flavor", "texture"].includes(g)) { assert.ok(n.pair, "a new pair after Neither on " + title); assert.equal(n.g, g, "same topic after " + title + " → " + n.title); assert.notEqual(n.title, title); hit++; }
      continue;
    }
    if (s.duel) { await (await pg.$$(".dcard"))[0].click(); continue; }
    if (s.opts) { await tapSetup(s); continue; }
  }
  assert.ok(hit >= 1, "saw Neither on a food or feel pair: " + log.join(" ; ") + " / last " + JSON.stringify(s));
});
await t("Back after Neither works", async () => {
  await newGame(); let s;
  for (let i = 0; i < 10; i++) { await pg.waitForTimeout(300); s = await screen(); if (s.pair) break; if (s.opts) await tapSetup(s); }
  const title = s.title; await pg.click("#neither"); await pg.waitForTimeout(400);
  assert.match(await pg.evaluate(() => document.querySelector(".host svg.masc").getAttribute("class")), /p-shrug/, "shrugs after Neither");
  await pg.click("#back"); await pg.waitForTimeout(400);
  assert.equal((await screen()).title, title);
});
await t("the donut mascot is on every question and teases every few taps", async () => {
  await newGame(); let teases = 0, screens = 0, s;
  for (let i = 0; i < 25; i++) {
    await pg.waitForTimeout(300); s = await screen(); if (s.win) break;
    const m = await pg.evaluate(() => { const v = document.querySelector(".host svg.masc"); return v && v.getAttribute("class"); });
    if (s.pair || s.duel) { screens++; assert.match(m || "", /masc/, "mascot on screen"); if (/face-t/.test(m)) { teases++; assert.match(m, /p-point/, "points when teasing"); } }
    if (s.pair) { await (await pg.$$(".side"))[1].click(); continue; }
    if (s.duel) { await (await pg.$$(".dcard"))[0].click(); continue; }
    if (s.opts) { await tapSetup(s); continue; }
  }
  assert.ok(teases >= 1 && teases <= Math.ceil(screens / 2), "teases " + teases + " of " + screens);
  await pg.screenshot({ path: "/home/claude/cravings/tests/shot_donut.png", clip: { x: 0, y: 200, width: 390, height: 360 } });
});
await t("the donut teases with your own low ratings", async () => {
  const line = await pg.evaluate(() => { const T = window.CRAVINGS_T; T.setRated([{ k: "x", n: "Hot Wings", r: 2, f: "wings", tags: ["spicy"] }]); return T.teaseFor(T.opt("k_wb", 0), null); });
  assert.equal(line, "Really? You gave the Hot Wings 2 stars last time.");
  const snack = await pg.evaluate(() => { const T = window.CRAVINGS_T; T.setRated([{ k: "B:store:trail-mix", n: "Trail Mix", r: 1, f: "snack", tags: ["nutty"] }]); const it = T.item("Takis Fuego") || T.item("Lay's Classic"); const out = it ? T.teaseFor(null, it) : "no item"; T.setRated([]); return out; });
  assert.ok(!/Trail Mix/.test(snack), "doesn't blame other snacks: " + snack);
});
await t("grab-and-go snacks have real names, and trail mix isn't the default anymore", async () => {
  const wins = [];
  for (let g = 0; g < 3; g++) {
    await newGame(); let s;
    for (let i = 0; i < 25; i++) {
      await pg.waitForTimeout(300); s = await screen(); if (s.win) break;
      const txt = await pg.evaluate(() => [...document.querySelectorAll(".opt")].map(b => b.textContent));
      if (s.opts && txt.some(x => /A snack/.test(x))) { await (await pg.$$(".opt"))[txt.findIndex(x => /A snack/.test(x))].click(); const nx = await pg.$("#next"); if (nx) await nx.click(); continue; }
      if (s.opts && txt.some(x => /Grab-and-go/.test(x))) { await (await pg.$$(".opt"))[txt.findIndex(x => /Grab-and-go/.test(x))].click(); continue; }
      if (s.pair) { await (await pg.$$(".side"))[g % 2].click(); continue; }
      if (s.duel) { await (await pg.$$(".dcard"))[0].click(); continue; }
      if (s.opts) { await tapSetup(s); continue; }
    }
    wins.push(await pg.evaluate(() => (document.querySelector(".wn") || {}).textContent || ""));
  }
  console.log("    snack picks: " + wins.map(w => w.slice(0, 40)).join(" | "));
  assert.ok(wins.every(w => w && !/Trail Mix/.test(w)), wins.join(" | "));
});
await t("No fast food / No chains switches are remembered and respected", async () => {
  await pg.goto(B); await pg.waitForSelector("#locf");
  await pg.click("#nochain"); await pg.waitForSelector('#nochain[aria-pressed="true"]');
  await pg.click("#nofast"); await pg.waitForSelector('#nofast[aria-pressed="true"]');
  await pg.screenshot({ path: "/home/claude/cravings/tests/shot_switches.png", clip: { x: 0, y: 200, width: 390, height: 520 } });
  await pg.waitForTimeout(800); await pg.goto(B); await pg.waitForSelector("#locf");
  await pg.waitForSelector('#nochain[aria-pressed="true"]', { timeout: 8000 }); // remembered after reload (once the profile loads)
  const chains = ["Capriotti", "Grotto", "MISSION BBQ", "Fractured Prune", "First Watch", "Starbucks"];
  for (let g = 0; g < 2; g++) {
    await newGame(); let s;
    for (let i = 0; i < 25; i++) {
      await pg.waitForTimeout(250); s = await screen(); if (s.win) break;
      if (s.pair) { await (await pg.$$(".side"))[g].click(); continue; }
      if (s.duel) { const txt = await pg.textContent(".duel"); assert.ok(!chains.some(c => txt.includes(c)), "chain in a dish round: " + txt); await (await pg.$$(".dcard"))[0].click(); continue; }
      if (s.opts) { await tapSetup(s); continue; }
    }
    const app = await pg.textContent("#app"); assert.ok(s.win, "a pick"); assert.ok(!chains.some(c => app.split("Why")[0].includes(c)), "chain picked: " + app.slice(0, 200));
  }
  await pg.goto(B); await pg.waitForSelector("#locf"); await pg.click("#nochain"); await pg.click("#nofast"); await pg.waitForTimeout(600);
});
await t("late at night it never picks a place that's closed", async () => {
  await pg.clock.setSystemTime(new Date("2026-12-11T23:40:00-05:00"));
  await newGame(); let s;
  for (let i = 0; i < 25; i++) {
    await pg.waitForTimeout(250); s = await screen(); if (s.win) break;
    if (await pg.$("#loosen")) break;
    if (s.pair) { await (await pg.$$(".side"))[0].click(); continue; }
    if (s.duel) { await (await pg.$$(".dcard"))[0].click(); continue; }
    if (s.opts) { await tapSetup(s); continue; }
  }
  const txt = await pg.textContent("#app");
  if (s.win) assert.ok(!/Closed now/.test(txt.split("Why")[0]), "picked a closed place: " + txt.slice(0, 300));
  else assert.match(txt, /closed right now/);
  console.log("    late-night result: " + (s.win ? "an open spot" : "nothing open message"));
  await pg.clock.setSystemTime(new Date("2026-12-11T12:20:00-05:00"));
});
console.log("\n" + ok + " game checks passed. Page errors: " + (errs.length ? errs.join(" | ") : "none"));
await browser.close(); server.close(); process.exit(errs.length ? 1 : 0);

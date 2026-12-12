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
const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, geolocation: { latitude: 38.6207, longitude: -75.1514 }, permissions: ["geolocation"] });
const pg = await ctx.newPage(); const errs = [];
pg.on("pageerror", e => errs.push(e.message));
await pg.route("**/fonts.googleapis.com/**", r => r.abort());
let ok = 0; const t = async (n, fn) => { await fn(); ok++; console.log("  ✓ " + n); };
const screen = () => pg.evaluate(() => ({
  pair: !!document.querySelector("#scard"), g: document.querySelector("#scard") && document.querySelector("#scard").dataset.g,
  title: (document.querySelector(".qt") || {}).textContent || "", opts: document.querySelectorAll(".opt").length,
  duel: !!document.querySelector(".dcard"), win: !!document.querySelector(".wn"), neither: !!document.querySelector("#neither"),
  multi: /Pick as many|Pick all|Pick any/.test(document.body.textContent) }));
async function newGame() { await pg.goto(B); await pg.waitForSelector("#locf"); await pg.click("#useme"); await pg.waitForSelector(".opt, #scard, .dcard", { timeout: 90000 }); }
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
  const title = s.title; await pg.click("#neither"); await pg.waitForTimeout(400); await pg.click("#back"); await pg.waitForTimeout(400);
  assert.equal((await screen()).title, title);
});
console.log("\n" + ok + " game checks passed. Page errors: " + (errs.length ? errs.join(" | ") : "none"));
await browser.close(); server.close(); process.exit(errs.length ? 1 : 0);

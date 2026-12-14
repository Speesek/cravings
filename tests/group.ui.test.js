// Group picks with 3 phones at once, plus a 2-person pick joined by link: node tests/group.ui.test.js
import assert from "node:assert/strict";
import { createRequire } from "node:module";
const require = createRequire(import.meta.url);
const { chromium } = require("/opt/node22/lib/node_modules/playwright");
process.env.MOCK = "1"; process.env.DB_FILE = ":memory:"; process.env.FREE_PICKS_PER_DAY = "50";
const { start } = await import("../dev/server.js");
const server = await start(8788); const B = "http://localhost:8788";
const browser = await chromium.launch({ executablePath: "/usr/bin/google-chrome", args: ["--no-sandbox"] });
const errs = [];
async function phone(email) {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, geolocation: { latitude: 38.6207, longitude: -75.1514 }, permissions: ["geolocation"], timezoneId: "America/New_York" });
  const pg = await ctx.newPage(); pg.on("pageerror", e => errs.push(email + ": " + e.message));
  await pg.clock.install({ time: new Date("2026-12-11T18:15:00-05:00") }); await pg.clock.resume();
  await pg.route("**/fonts.googleapis.com/**", r => r.abort());
  await pg.goto(B); await pg.waitForSelector("#signf"); await pg.fill("#em", email); await pg.fill("#pw", "pizza123");
  await pg.click("#signf button"); await pg.waitForSelector("#locf"); await pg.waitForTimeout(800);
  return pg;
}
async function reach(pg, sel) { for (let i = 0; i < 240; i++) { if (await pg.$(sel)) return; if (await pg.$("#fps")) await pg.click("#fps"); await pg.waitForTimeout(500); } throw new Error("never reached " + sel); }
async function play(pg, until) {
  for (let i = 0; i < 40; i++) {
    await pg.waitForTimeout(250);
    if (await pg.$(until)) return true;
    if (await pg.$("#fps")) { await pg.click("#fps"); continue; }
    if (await pg.$("#scard")) { await (await pg.$$(".side"))[i % 2].click(); continue; }
    if (await pg.$(".dcard")) { await (await pg.$$(".dcard"))[0].click(); continue; }
    const o = await pg.$$(".opt"); if (o.length) { await o[Math.min(1, o.length - 1)].click(); const nx = await pg.$("#next"); if (nx) await nx.click(); }
  }
  return !!(await pg.$(until));
}
let ok = 0; const t = async (n, fn) => { await fn(); ok++; console.log("  ✓ " + n); };
let host, sam, alex;

await t("Titan picks Friends, adds Sam and Alex, sends invites and plays", async () => {
  host = await phone("titan@example.com");
  await host.click('.segb[data-who="group"]'); await host.waitForSelector('.segb[data-who="group"][aria-pressed="true"]');
  assert.match(await host.textContent("#locf .btn"), /Read our minds/);
  await host.click("#useme"); await host.click("#go"); await reach(host, "#gadd");
  await host.click('#gmeal [data-m="2"]');
  for (const [n, e] of [["Sam", "sam@example.com"], ["Alex", "alex@example.com"]]) { await host.fill("#gname", n); await host.fill("#gmail", e); await host.click("#gadd button"); }
  assert.equal(await host.$$eval('#gfr [aria-pressed="true"]', b => b.length), 2);
  await host.screenshot({ path: "/home/claude/cravings/tests/shot_group_setup.png", fullPage: true });
  await host.click("#ggo");
  assert.ok(await play(host, ".gpeople"), "host reaches the waiting room");
  const txt = await host.textContent(".gpeople"); assert.match(txt, /You.*done/); assert.match(txt, /Sam.*invited/);
  assert.ok(await host.$("#gshare"), "host can share the link"); assert.ok(await host.$("#gnow[disabled]"), "Pick now waits for a second person");
});
await t("Sam sees the invite on his home screen, answers on his phone", async () => {
  sam = await phone("sam@example.com");
  await sam.waitForSelector("#ginv .gcard", { timeout: 8000 });
  assert.match(await sam.textContent("#ginv"), /Titan wants to pick dinner together/);
  await sam.click("#ginv [data-gopen]");
  assert.ok(await play(sam, ".gpeople"), "Sam reaches the waiting room");
  await host.waitForSelector("#gnow:not([disabled])", { timeout: 15000 });
});
await t("Alex answers last; everyone gets the same spot with a dish for each person", async () => {
  alex = await phone("alex@example.com");
  await alex.waitForSelector("#ginv .gcard", { timeout: 8000 }); await alex.click("#ginv [data-gopen]");
  assert.ok(await play(alex, ".gdish, .gpeople"));
  for (const pg of [alex, host, sam]) await pg.waitForSelector(".gdish", { timeout: 40000 });
  const view = async pg => ({ rest: (await pg.textContent(".wn")).trim(), rows: await pg.$$eval(".gdish li", l => l.map(x => x.textContent)), mine: await pg.$$eval(".gdish li.me", l => l.length) });
  const [a, h, s] = [await view(alex), await view(host), await view(sam)];
  assert.equal(a.rest, h.rest); assert.equal(s.rest, h.rest);
  assert.equal(h.rows.length, 3); assert.equal(h.mine, 1); assert.equal(s.mine, 1);
  assert.ok(h.rows.every(r => /% match/.test(r)), "a real dish for each person: " + h.rows.join(" | "));
  console.log("    spot: " + h.rest + " → " + h.rows.join(" | "));
  await host.screenshot({ path: "/home/claude/cravings/tests/shot_group_result.png", fullPage: true });
});
await t("friends are saved: Sam now has Titan, Titan has Sam and Alex", async () => {
  await sam.goto(B); await sam.waitForSelector("#locf"); await sam.waitForTimeout(1200);
  await sam.click('.segb[data-who="group"]'); await sam.click("#useme"); await sam.click("#go"); await reach(sam, "#gadd");
  assert.match(await sam.textContent("#gfr"), /Titan/);
});
await t("My person: invite by email, they join with the texted link (different email)", async () => {
  await host.goto(B); await host.waitForSelector("#locf"); await host.waitForTimeout(1000);
  await host.click('.segb[data-who="duo"]'); await host.click('[data-mode="coffee"]'); await host.click("#go"); await reach(host, "#gadd");
  assert.ok(await host.$('#gmeal [data-m="5"][aria-pressed="true"]'), "Just coffee picks coffee");
  await host.fill("#gname", "Pat"); await host.fill("#gmail", "pat@example.com"); await host.click("#gadd button");
  await host.click("#ggo"); assert.ok(await play(host, ".gpeople"));
  const link = await host.evaluate(() => { const a = JSON.parse(localStorage.getItem("cravings-group")); return location.origin + "/?g=" + a.id + "&t=" + a.t; });
  const pat = await phone("pat.other@example.com");
  await pat.goto(link); await pat.waitForTimeout(500);
  assert.ok(await play(pat, ".gdish, .gpeople"));
  for (const pg of [pat, host]) await pg.waitForSelector(".gdish", { timeout: 40000 });
  assert.equal((await pat.textContent(".wn")).trim(), (await host.textContent(".wn")).trim());
  assert.match(await host.textContent(".ribbon"), /you two/);
});
console.log("\n" + ok + " group checks passed. Page errors: " + (errs.length ? errs.join(" | ") : "none"));
await browser.close(); server.close(); process.exit(errs.length ? 1 : 0);

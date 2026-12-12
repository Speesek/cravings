// Phone preview (no server): two built-in areas, simulated sign-in.
import assert from "node:assert/strict";
import { createRequire } from "node:module";
const require = createRequire(import.meta.url);
const { chromium } = require("/opt/node22/lib/node_modules/playwright");
const b = await chromium.launch({ executablePath: "/usr/bin/google-chrome", args: ["--no-sandbox"] });
const pg = await (await b.newContext({ viewport: { width: 390, height: 844 } })).newPage(); const errs = [];
pg.on("pageerror", e => errs.push(e.message)); await pg.route("**/fonts.googleapis.com/**", r => r.abort());
await pg.goto("file:///home/claude/cravings/dev/preview.html"); await pg.waitForSelector("#signf");
await pg.fill("#em", "titan@example.com"); await pg.click("#signf button"); await pg.waitForSelector("#locf");
for (const town of ["Long Neck, DE", "Dunn, NC"]) {
  await pg.goto("file:///home/claude/cravings/dev/preview.html"); await pg.waitForSelector("#locf");
  await pg.fill("#loc", town); await pg.click("#locf button[type=submit]");
  for (let i = 0; i < 45 && !(await pg.$(".wn")); i++) {
    if (await pg.$("#fps")) { await pg.click("#fps"); await pg.waitForTimeout(250); continue; }
    const c = await pg.$$(".dcard, .side"); if (c.length && !(await pg.$(".opt"))) { await c[0].click(); await pg.waitForTimeout(330); continue; }
    const o = await pg.$$(".opt"); if (!o.length) { await pg.waitForTimeout(300); continue; }
    await o[0].click(); if (await pg.$("#next")) await pg.click("#next"); await pg.waitForTimeout(250);
  }
  await pg.waitForTimeout(900);
  const txt = await pg.textContent("#app"); assert.ok(await pg.$(".wn"), town + " result");
  console.log("  ✓", town, "→", (await pg.textContent(".wn")).trim(), "|", (txt.match(/Open till [0-9:APM ]+|Closed now[^.]*/) || ["?"])[0]);
  await pg.screenshot({ path: "/home/claude/cravings/tests/pv_" + town.slice(0, 4).trim() + ".png", fullPage: true });
}
console.log("Page errors:", errs.length ? errs : "none"); await b.close(); process.exit(errs.length ? 1 : 0);

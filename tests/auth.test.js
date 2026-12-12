// Password sign-in against a fake Supabase Auth: node tests/auth.test.js
import assert from "node:assert/strict";
import { createRequire } from "node:module";
const require = createRequire(import.meta.url);
const { chromium } = require("/opt/node22/lib/node_modules/playwright");
process.env.MOCK = "1"; process.env.DB_FILE = ":memory:";
const { start } = await import("../dev/server.js");
const server = await start(8799);
const B = "http://localhost:8799", SB = "https://sb.example.test";
const UID = "11111111-2222-4333-8444-555555555555", TOK = "test-" + UID;
const browser = await chromium.launch({ executablePath: "/usr/bin/google-chrome", args: ["--no-sandbox"] });
const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
const pg = await ctx.newPage(); const errs = [], calls = [];
pg.on("pageerror", e => errs.push(e.message));
await pg.route("**/fonts.googleapis.com/**", r => r.abort());
// The app talks to the real (non-mock) Supabase paths; the server still accepts test- tokens.
await pg.route(B + "/api/config", r => r.fulfill({ json: { supabaseUrl: SB, supabaseAnonKey: "sb_publishable_x", free: 5, radius: 10, mock: false, google: false } }));
let users = {}, signupLimited = false;
await pg.route(SB + "/auth/v1/**", async r => {
  const u = new URL(r.request().url()), b = JSON.parse(r.request().postData() || "{}"), path = u.pathname.replace("/auth/v1/", "") + (u.search.includes("grant_type=password") ? "?pw" : "");
  calls.push(r.request().method() + " " + path);
  const sess = { access_token: TOK, refresh_token: "r1", expires_in: 3600, token_type: "bearer", user: { id: UID } };
  if (path === "signup") {
    if (signupLimited) return r.fulfill({ status: 429, json: { code: 429, error_code: "over_request_rate_limit", msg: "Request rate limit reached" } });
    if (users[b.email]) return r.fulfill({ status: 422, json: { code: 422, error_code: "user_already_exists", msg: "User already registered" } });
    users[b.email] = b.password; return r.fulfill({ json: sess });
  }
  if (path === "token?pw") return users[b.email] === b.password ? r.fulfill({ json: sess }) : r.fulfill({ status: 400, json: { code: 400, error_code: "invalid_credentials", msg: "Invalid login credentials" } });
  if (path === "recover") return r.fulfill({ status: 429, json: { code: 429, error_code: "over_email_send_rate_limit", msg: "email rate limit exceeded" } });
  if (path === "user" && r.request().method() === "PUT") { users["a@b.co"] = b.password; return r.fulfill({ json: { id: UID } }); }
  if (path === "logout") return r.fulfill({ status: 204, body: "" });
  return r.fulfill({ status: 404, json: { msg: "not found" } });
});
let ok = 0; const t = async (n, fn) => { await fn(); ok++; console.log("  ✓ " + n); };
const txt = () => pg.textContent("#app");

await t("create an account signs you straight in", async () => {
  await pg.goto(B); await pg.waitForSelector("#signf");
  assert.ok(await pg.$("#pw"), "has a password box"); assert.ok(!(await pg.$("#gsign")), "Google hidden");
  await pg.click('[data-sm="up"]'); await pg.fill("#em", "a@b.co"); await pg.fill("#pw", "pizza123"); await pg.click("#signf button");
  await pg.waitForSelector("#locf"); assert.deepEqual(calls.slice(-1), ["POST signup"]);
  await pg.screenshot({ path: "/home/claude/cravings/tests/shot_auth_home.png", fullPage: true });
});
await t("signing up again with the same email says to sign in", async () => {
  await pg.evaluate(() => localStorage.removeItem("cravings-session")); await pg.goto(B); await pg.waitForSelector("#signf");
  await pg.click('[data-sm="up"]'); await pg.fill("#em", "a@b.co"); await pg.fill("#pw", "pizza123"); await pg.click("#signf button");
  await pg.waitForFunction(() => /already has an account/.test(document.querySelector("#app").textContent));
});
await t("wrong password says so", async () => {
  await pg.click('[data-sm="in"]'); await pg.fill("#em", "a@b.co"); await pg.fill("#pw", "wrongpass"); await pg.click("#signf button");
  await pg.waitForFunction(() => /don’t match/.test(document.querySelector("#app").textContent));
  assert.match(await txt(), /Welcome to Cravings/);
});
await t("short password is caught before sending", async () => {
  const n = calls.length; await pg.fill("#em", "a@b.co"); await pg.fill("#pw", "abc");
  await pg.evaluate(() => document.getElementById("signf").requestSubmit ? document.querySelector("#pw").removeAttribute("minlength") : 0);
  await pg.click("#signf button"); await pg.waitForFunction(() => /at least 6/.test(document.querySelector("#app").textContent));
  assert.equal(calls.length, n);
});
await t("right password signs in", async () => {
  await pg.fill("#em", "a@b.co"); await pg.fill("#pw", "pizza123"); await pg.click("#signf button");
  await pg.waitForSelector("#locf"); assert.equal(calls.at(-1), "POST token?pw");
});
await t("forgot password explains the email limit", async () => {
  await pg.evaluate(() => localStorage.removeItem("cravings-session")); await pg.goto(B); await pg.waitForSelector("#signf");
  await pg.click('[data-sm="forgot"]'); assert.ok(!(await pg.$("#pw")));
  await pg.fill("#em", "a@b.co"); await pg.click("#signf button");
  await pg.waitForFunction(() => /Too many emails/.test(document.querySelector("#app").textContent));
});
await t("reset link opens 'Set a new password' and saves it", async () => {
  await pg.goto(B + "/?from=email#access_token=" + TOK + "&refresh_token=r2&expires_in=3600&type=recovery"); await pg.waitForSelector("#pw");
  assert.match(await txt(), /Set a new password/); assert.ok(!(await pg.$("#em")));
  await pg.fill("#pw", "newpass99"); await pg.click("#signf button"); await pg.waitForSelector("#locf");
  assert.equal(calls.at(-1), "PUT user"); assert.match(await txt(), /new password is saved/);
  await pg.goto(B); await pg.waitForSelector("#locf"); assert.ok(!(await pg.$("#pw")), "no repeat after reload");
});
console.log("\n" + ok + " sign-in checks passed. Page errors: " + (errs.length ? errs.join(" | ") : "none"));
await browser.close(); server.close(); process.exit(errs.length ? 1 : 0);

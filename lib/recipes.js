// Recipe search: "type a dish" or "what's in my fridge". Claude writes one home recipe that skips the
// player's never-eats and allergies. 10 a day per player (separate from the 5 free restaurant picks),
// plus a whole-app daily cap so credit can't run away.
import { getDb } from "./db.js";
import { claude } from "./providers.js";
import { fail } from "./core.js";

export const RECIPES_PER_DAY = +(process.env.RECIPES_PER_DAY || 10);
const APP_RECIPES_PER_DAY = +(process.env.APP_RECIPES_PER_DAY || 3000);
const day = () => new Date().toISOString().slice(0, 10);
const str = (v, n) => String(v == null ? "" : v).replace(/[\u0000-\u001f<>]/g, " ").replace(/\s+/g, " ").trim().slice(0, n);
const list = (v, n, len) => (Array.isArray(v) ? v : []).map(x => str(x, len)).filter(Boolean).slice(0, n);
const HEAT = ["no spicy heat at all", "mild", "medium heat", "hot", "extra hot"];

const SYSTEM = `You write home recipes for Cravings, a food app. Reply with JSON only, no other text.
Shape: {"name":"","time":"25 min","serves":"2","description":"under 25 words","ingredients":["up to 14 items, each with an amount"],"steps":["up to 9 short steps"],"note":"","uses":[],"extra":[],"category":"burger|pizza|mexican|bbq|seafood|asian|italian|steak|sub|sweets|healthy|wings|southern|bfast|coffee|snack|pot"}
Rules:
- One realistic recipe for a home kitchen with grocery-store ingredients. Plain, friendly words.
- NEVER include anything on the person's never-eat or allergy lists, or ingredients that commonly contain those allergens. If the dish they asked for normally has one, make a safe swap and say what you swapped in "note" (under 25 words). Otherwise "note" is "".
- Match their heat level.
- Fridge mode: use mostly the ingredients they listed. Put the listed ones you used in "uses" and anything else they'd need (beyond salt, pepper, oil, butter, flour, sugar, garlic, onion, common spices) in "extra".
- If the request isn't food or a dish someone could cook, reply {"error":"not_food"}.`;

function parse(txt) {
  const s = String(txt || ""), a = s.indexOf("{"), b = s.lastIndexOf("}");
  if (a < 0 || b <= a) return null;
  try { return JSON.parse(s.slice(a, b + 1)); } catch { return null; }
}

export async function writeRecipe(u, b) {
  const mode = b.mode === "fridge" ? "fridge" : "dish";
  const q = str(b.q, mode === "fridge" ? 240 : 80);
  if (q.length < 2) fail(400, mode === "fridge" ? "List a few things you have." : "Type a dish to make.");
  const c = b.prefs && typeof b.prefs === "object" ? b.prefs : {};
  const never = list(c.never, 20, 40), allergies = list(c.allergies, 12, 40), heat = [0, 1, 2, 3, 4].includes(+c.heat) ? +c.heat : 2;
  const db = await getDb(), k = "rc:" + u.id + ":" + day();
  const used = await db.bump(k);
  if (used > RECIPES_PER_DAY) { await db.bump(k, -1); fail(429, "That's your " + RECIPES_PER_DAY + " recipes for today. Your recipe box still works, and you get " + RECIPES_PER_DAY + " more tomorrow!"); }
  const all = await db.bump("g:recipes:" + day());
  if (all > APP_RECIPES_PER_DAY) { await db.bump(k, -1); fail(503, "Cravings is extra busy today. Try again tomorrow."); }
  const ask = (mode === "fridge" ? "Fridge mode. Ingredients I have: " + q : "Recipe for: " + q) +
    "\nNever-eats: " + (never.join(", ") || "none") + "\nALLERGIES (never include): " + (allergies.join(", ") || "none") + "\nHeat level: " + HEAT[heat] +
    (b.again ? "\nGive a different take than the usual version." : "");
  let v = null;
  try { v = parse(await (await claude()).read(SYSTEM, [{ type: "text", text: ask }], 1400)); }
  catch (e) { console.error("recipe", e.message); }
  if (!v || v.error === "not_food") {
    await db.bump(k, -1);
    fail(v && v.error === "not_food" ? 400 : 502, v && v.error === "not_food" ? "That doesn't sound like a dish. Try something like \"chicken alfredo\"." : "I couldn't write that one. Try again in a minute.");
  }
  const r = { name: str(v.name, 70), time: str(v.time, 20), serves: str(v.serves, 12), desc: str(v.description, 200), ing: list(v.ingredients, 16, 120), st: list(v.steps, 10, 400),
    note: str(v.note, 200), uses: list(v.uses, 16, 60), extra: list(v.extra, 16, 60), cat: str(v.category, 12).toLowerCase(), q, mode };
  if (!r.name || !r.ing.length || !r.st.length) { await db.bump(k, -1); fail(502, "I couldn't write that one. Try again in a minute."); }
  return { recipe: r, left: Math.max(0, RECIPES_PER_DAY - used) };
}

export async function recipesLeft(u) { const db = await getDb(); return Math.max(0, RECIPES_PER_DAY - await db.count("rc:" + u.id + ":" + day())); }

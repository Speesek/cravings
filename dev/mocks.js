// Offline stand-ins for Google, restaurant websites and Claude (MOCK=1).
// Built from real Long Neck, DE research so the game has realistic data to play with.
import { readFileSync } from "node:fs";
const FX = JSON.parse(readFileSync(new URL("./fixtures.json", import.meta.url)));
const BY = new Map(FX.map(f => [f.id, f]));
const KIND = t => t === "coffee_shop" ? "coffee" : t === "bakery" ? "sweets" : t === "gas_station" ? "other" : "food";
export const calls = { search: 0, details: 0, claude: 0, web: 0 };

function periods(h) {
  const out = [];
  h.forEach((s, day) => {
    if (!s) return;
    for (const seg of s.split(",")) {
      const [a, b] = seg.split("-").map(t => { const [x, y] = t.split(":"); return (+x) * 60 + (+(y || 0)); });
      if (a === 0 && b === 1440 && h.every(v => v === "0-24")) { out.length = 0; out.push({ open: { day: 0, hour: 0, minute: 0 } }); return; }
      const cd = (day + Math.floor(b / 1440)) % 7, cm = b % 1440;
      out.push({ open: { day, hour: Math.floor(a / 60), minute: a % 60 }, close: { day: cd, hour: Math.floor(cm / 60), minute: cm % 60 } });
    }
  });
  return out;
}
const PL = ["PRICE_LEVEL_FREE", "PRICE_LEVEL_INEXPENSIVE", "PRICE_LEVEL_MODERATE", "PRICE_LEVEL_EXPENSIVE"];

const slow = () => process.env.MOCK_SLOW_MS ? new Promise(r => setTimeout(r, +process.env.MOCK_SLOW_MS)) : null; // tests can make the fakes slow
export const google = {
  async idsInBox(q, box) {
    await slow();
    calls.search++;
    const want = /coffee/.test(q) ? ["coffee"] : /bakery|dessert/.test(q) ? ["sweets"] : /fast food|bar/.test(q) ? ["food", "other"] : ["food", "coffee", "sweets"];
    return FX.filter(f => f.lat >= box.lo[0] && f.lat < box.hi[0] && f.lng >= box.lo[1] && f.lng < box.hi[1] && want.includes(KIND(f.type))).slice(0, 60).map(f => f.id);
  },
  async details(id) {
    calls.details++;
    const f = BY.get(id); if (!f) return null;
    return {
      id, displayName: { text: f.name }, primaryType: f.type, types: f.type === "gas_station" ? ["gas_station", "point_of_interest"] : [f.type, "restaurant", "food", "point_of_interest"],
      businessStatus: "OPERATIONAL", websiteUri: f.dishes === null ? undefined : "https://mock.local/site/" + id,
      shortFormattedAddress: f.addr, formattedAddress: f.addr + ", DE", location: { latitude: f.lat, longitude: f.lng },
      regularOpeningHours: { periods: periods(f.h) }, currentOpeningHours: { openNow: true }, priceLevel: PL[f.p] || undefined,
      rating: f.rt, userRatingCount: f.rn, nationalPhoneNumber: f.ph, googleMapsUri: "https://maps.google.com/?cid=" + id.length,
      // about a third of places don't deliver, so delivery games have something to skip
      delivery: f.name.length % 3 !== 0, takeout: true, dineIn: f.type !== "meal_takeaway",
      openingDate: id.includes("Taco") ? { year: new Date().getFullYear(), month: new Date().getMonth() + 1, day: 1 } : undefined,
      reviews: (Array.isArray(f.dishes) ? f.dishes : []).slice(0, 4).map((x, i) => ({ rating: 5 - (i % 2), relativePublishTimeDescription: (i + 1) + " months ago",
        text: { text: "Stopped in on a road trip. The " + x.name.toLowerCase() + " was " + ["unreal, honestly the best around", "really good and came out fast", "huge and so good", "worth the drive"][i] + "! Parking was easy." },
        authorAttribution: { displayName: ["Jamie L.", "Chris P.", "Morgan T.", "Sky W."][i], uri: "https://www.google.com/maps/contrib/10" + i } }))
        .concat([{ rating: 4, relativePublishTimeDescription: "a week ago", text: { text: "Friendly staff and clean tables." }, authorAttribution: { displayName: "Pat R." } }])
    };
  },
  async geocode(q) {
    const s = q.toLowerCase();
    const T = [["long neck|19966", 38.6207, -75.1514, "Long Neck, DE"], ["rehoboth|19971", 38.7209, -75.0760, "Rehoboth Beach, DE"], ["millsboro", 38.5915, -75.2913, "Millsboro, DE"], ["lewes|19958", 38.7746, -75.1393, "Lewes, DE"]];
    for (const [re, lat, lng, label] of T) if (new RegExp(re).test(s)) return { lat, lng, label };
    return null;
  }
};

function menuHtml(f) {
  let list = f.dishes;
  if (typeof list === "string") list = BY.get("ChIJmockStarbucksLongNeck01").dishes;
  return `<html><head><title>${f.name} Menu</title><script>var x=1</script></head><body><h1>${f.name}</h1><h2>Menu</h2><ul>` +
    list.map(d => `<li><b>${d.name}</b> &mdash; ${d.desc} <span>$${(9 + d.name.length % 12)}.99</span></li>`).join("") + "</ul></body></html>";
}
export const web = {
  async get(url) {
    calls.web++;
    const m = /\/site\/([^/]+)(\/menu)?$/.exec(url); if (!m) return null;
    const f = BY.get(m[1]); if (!f || f.dishes === null) return null;
    if (!m[2]) return { url, html: `<html><body><h1>Welcome to ${f.name}</h1><nav><a href="/site/${f.id}/menu">Our Menu</a> <a href="/about">About</a></nav><p>Family owned. Come hungry.</p></body></html>`.replace('href="/site', 'href="https://mock.local/site') };
    return { url, html: menuHtml(f) };
  }
};

// Pretends to be Claude: reads the menu text, tags items, and (on purpose) adds one invented
// item so tests prove the server drops anything that isn't on the page.
export const claude = {
  async read(system, content) {
    await slow();
    calls.claude++;
    if (String(system).startsWith("You check food photos")) return process.env.MOCK_REJECT_PHOTOS === "1" ? '{"ok":false,"why":"it shows a card number"}' : '{"ok":true}';
    if (String(system).startsWith("You check profile pictures")) return process.env.MOCK_REJECT_PHOTOS === "1" ? '{"ok":false,"why":"it looks like a photo of an ID card"}' : '{"ok":true}';
    if (String(system).startsWith("You write home recipes")) {
      // Pretend recipe writer: echoes the request, and swaps peanuts out when they're an allergy
      const t = content.map(c => c.text || "").join("\n"), fridge = /^Fridge mode/.test(t);
      const q = (t.match(/(?:Recipe for|Ingredients I have): (.*)/) || [])[1] || "";
      if (/rock|shoe|gasoline/i.test(q)) return JSON.stringify({ error: "not_food" });
      const pnut = /ALLERGIES \(never include\): .*peanut/i.test(t) && /peanut/i.test(q);
      const name = fridge ? "Skillet " + q.split(/,| and /)[0].trim() + " Bowl" : q.replace(/\b\w/g, c => c.toUpperCase());
      return JSON.stringify({ name: pnut ? name.replace(/peanut/i, "Sunflower") : name, time: "25 min", serves: "2", description: "A cozy, easy version made at home.",
        ingredients: [pnut ? "3 tbsp sunflower seed butter" : "2 cups main ingredient", "1 tbsp olive oil", "1 clove garlic", "Salt and pepper"],
        steps: ["Prep everything.", "Cook it in a skillet for 10 minutes.", "Season and serve."], note: pnut ? "Swapped peanut butter for sunflower seed butter." : "",
        uses: fridge ? q.split(/,| and /).map(x => x.trim()).filter(Boolean).slice(0, 3) : [], extra: fridge ? ["Rice"] : [], category: "pot" });
    }
    const text = content.map(c => c.text || "").join("\n");
    const f = FX.find(x => text.includes(x.name + "\n") || text.includes("\n" + x.name));
    let list = f ? f.dishes : []; if (typeof list === "string") list = BY.get("ChIJmockStarbucksLongNeck01").dishes;
    const dishes = (list || []).filter(d => text.includes(d.name.replace(/&/g, "&"))).map(d => ({ name: d.name, desc: d.desc, tags: d.tags, family: d.family }));
    dishes.push({ name: "Chef's Secret Lobster Thermidor", desc: "Not on the menu", tags: "seafood hot indulgent", family: "seafood" });
    return JSON.stringify({ name: f ? f.name : null, dishes, typical_main_price: 14 });
  }
};

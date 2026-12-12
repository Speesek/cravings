// Outside services: Google Places (New) + Geocoding, Anthropic, and restaurant websites.
// With MOCK=1 these are swapped for local fakes (dev/mocks.js) so everything runs offline.
const env = process.env;
const T = (ms) => AbortSignal.timeout(ms);

/* ---------------- Google ---------------- */
const PLACES = "https://places.googleapis.com/v1";
const realGoogle = {
  // IDs-only Text Search: free and unlimited (Essentials IDs Only SKU). Returns place IDs inside the box.
  async idsInBox(textQuery, box) {
    const ids = []; let pageToken;
    for (let page = 0; page < 3; page++) {
      const body = { textQuery, pageSize: 20, locationRestriction: { rectangle: { low: { latitude: box.lo[0], longitude: box.lo[1] }, high: { latitude: box.hi[0], longitude: box.hi[1] } } } };
      if (pageToken) body.pageToken = pageToken;
      const r = await fetch(PLACES + "/places:searchText", { method: "POST", signal: T(8000),
        headers: { "Content-Type": "application/json", "X-Goog-Api-Key": env.GOOGLE_MAPS_KEY, "X-Goog-FieldMask": "places.id,nextPageToken" }, body: JSON.stringify(body) });
      if (!r.ok) throw new Error("google search " + r.status + " " + (await r.text()).slice(0, 160));
      const j = await r.json();
      for (const p of j.places || []) ids.push(p.id);
      if (!j.nextPageToken) break;
      pageToken = j.nextPageToken;
    }
    return ids;
  },
  // One Place Details call. The fields asked for decide the price tier (see README).
  async details(id, fields) {
    const r = await fetch(PLACES + "/places/" + encodeURIComponent(id), { signal: T(8000),
      headers: { "X-Goog-Api-Key": env.GOOGLE_MAPS_KEY, "X-Goog-FieldMask": fields.join(",") } });
    if (r.status === 404) return null;
    if (!r.ok) throw new Error("google details " + r.status + " " + (await r.text()).slice(0, 160));
    return r.json();
  },
  async geocode(q) {
    const u = "https://maps.googleapis.com/maps/api/geocode/json?components=country:US&address=" + encodeURIComponent(q) + "&key=" + env.GOOGLE_MAPS_KEY;
    const r = await fetch(u, { signal: T(8000) });
    if (!r.ok) throw new Error("geocode " + r.status);
    const j = await r.json(), g = j.results && j.results[0];
    if (!g) return null;
    const comp = t => (g.address_components.find(c => c.types.includes(t)) || {});
    const city = comp("locality").long_name || comp("sublocality").long_name || comp("postal_town").long_name || comp("administrative_area_level_3").long_name || comp("postal_code").long_name || "";
    const st = comp("administrative_area_level_1").short_name || "";
    return { lat: g.geometry.location.lat, lng: g.geometry.location.lng, label: [city, st].filter(Boolean).join(", ") || g.formatted_address };
  }
};

/* ---------------- Anthropic (reads menus) ---------------- */
const realClaude = {
  async read(system, content, maxTokens = 4096) {
    const r = await fetch("https://api.anthropic.com/v1/messages", { method: "POST", signal: T(45000),
      headers: { "Content-Type": "application/json", "x-api-key": env.ANTHROPIC_API_KEY, "anthropic-version": "2023-06-01" },
      body: JSON.stringify({ model: env.CLAUDE_MODEL || "claude-haiku-5-5", max_tokens: maxTokens, system, messages: [{ role: "user", content }] }) });
    if (!r.ok) throw new Error("claude " + r.status + " " + (await r.text()).slice(0, 200));
    const j = await r.json();
    return (j.content || []).filter(b => b.type === "text").map(b => b.text).join("");
  }
};

/* ---------------- Restaurant websites ---------------- */
const realWeb = {
  async get(url) {
    const r = await fetch(url, { redirect: "follow", signal: T(9000), headers: { "User-Agent": "CravingsMenuReader/1.0 (reads public menus once; contact via site)", Accept: "text/html,application/pdf;q=0.9,*/*;q=0.5" } });
    if (!r.ok) return null;
    const type = (r.headers.get("content-type") || "").toLowerCase();
    const buf = Buffer.from(await r.arrayBuffer());
    if (buf.length > 4.5e6) return null;
    if (type.includes("pdf") || /\.pdf(\?|$)/i.test(r.url)) return { url: r.url, pdf: buf.toString("base64") };
    return { url: r.url, html: buf.toString("utf8") };
  }
};

let mocks = null;
async function m() { if (!mocks) mocks = await import("../dev/mocks.js"); return mocks; }
export async function google() { return env.MOCK === "1" ? (await m()).google : realGoogle; }
export async function claude() { return env.MOCK === "1" ? (await m()).claude : realClaude; }
export async function web() { return env.MOCK === "1" ? (await m()).web : realWeb; }

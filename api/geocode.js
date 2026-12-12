// Turn "Long Neck, DE" or a ZIP into a point (Geocoding API, Essentials tier).
import { handler, send, requireUser, query, fail } from "../lib/core.js";
import { google } from "../lib/providers.js";
export default handler(async (req, res) => {
  await requireUser(req);
  const q = String(query(req).q || "").trim().slice(0, 120);
  if (q.length < 2) fail(400, "Type a town, ZIP code or address.");
  const g = await google(), r = await g.geocode(q);
  if (!r) fail(404, "I couldn't find that place. Try a town and state, like Dunn, NC.");
  send(res, 200, r);
});

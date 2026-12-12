// Runs every 10 minutes on Vercel: keeps reading menus for places found but not read yet.
import { handler, send, fail, buildPlace } from "../lib/core.js";
import { getDb } from "../lib/db.js";
export default handler(async (req, res) => {
  const want = process.env.CRON_SECRET;
  if (!want || (req.headers.authorization || "") !== "Bearer " + want) fail(401, "No.");
  const db = await getDb(), t0 = Date.now(); let n = 0;
  while (Date.now() - t0 < 22000) {
    const batch = await db.placesToBuild(null, 6); if (!batch.length) break;
    const r = await Promise.all(batch.map(buildPlace)); n += batch.length;
    if (r.includes("capped")) break;
  }
  send(res, 200, { built: n });
});

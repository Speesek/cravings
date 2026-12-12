// A player's saved taste profile and ratings.
import { handler, send, requireUser, body, query, fail, docAllowed } from "../lib/core.js";
import { getDb } from "../lib/db.js";
export default handler(async (req, res) => {
  const u = await requireUser(req), db = await getDb();
  if (req.method === "GET") {
    const path = String(query(req).path || "");
    if (!docAllowed(path, u.id)) fail(403, "Not yours.");
    const data = await db.getDoc(path);
    return send(res, 200, { exists: !!data, data });
  }
  if (req.method === "PUT" || req.method === "POST") {
    const b = await body(req), path = String(b.path || "");
    if (!docAllowed(path, u.id)) fail(403, "Not yours.");
    if (!b.data || typeof b.data !== "object" || JSON.stringify(b.data).length > 200000) fail(400, "Too big.");
    await db.setDoc(path, u.id, b.data);
    return send(res, 200, { ok: true });
  }
  fail(405, "Use GET or PUT.");
});

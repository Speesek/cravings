// Live hours, address, phone and price for the final picks. Counts as one of the day's free picks.
import { handler, send, requireUser, body, pickDetails, fail } from "../lib/core.js";
export default handler(async (req, res) => {
  if (req.method !== "POST") fail(405, "Use POST.");
  const u = await requireUser(req), b = await body(req);
  send(res, 200, await pickDetails(u, b.ids, b.game));
});

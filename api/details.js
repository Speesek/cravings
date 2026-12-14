// Live hours, address, phone and price for the final picks. Counts as one of the day's free picks.
import { handler, send, requireUser, body, pickDetails, fail } from "../lib/core.js";
import { billFor } from "../lib/groups.js";
export default handler(async (req, res) => {
  if (req.method !== "POST") fail(405, "Use POST.");
  const u = await requireUser(req), b = await body(req);
  // a group pick counts as one of the host's free picks
  const who = b.group ? await billFor(u, String(b.group)) : u;
  send(res, 200, await pickDetails(who, b.ids, b.group ? "grp" + String(b.group).slice(0, 16) : b.game));
});

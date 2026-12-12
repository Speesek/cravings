import { handler, send, requireUser, community } from "../lib/core.js";
export default handler(async (req, res) => { await requireUser(req); send(res, 200, await community()); });

import { handler, send } from "../lib/core.js";
export default handler(async (req, res) => send(res, 200, { ok: true, mock: process.env.MOCK === "1" }));

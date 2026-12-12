// Public settings the browser needs (no secrets here).
import { handler, send, CFG } from "../lib/core.js";
export default handler(async (req, res) => send(res, 200, {
  supabaseUrl: process.env.SUPABASE_URL || "", supabaseAnonKey: process.env.SUPABASE_ANON_KEY || "",
  free: CFG.free, radius: CFG.radius, mock: process.env.MOCK === "1"
}));

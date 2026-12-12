// Public settings the browser needs (no secrets here).
import { handler, send, CFG, SB_URL } from "../lib/core.js";
export default handler(async (req, res) => send(res, 200, {
  supabaseUrl: SB_URL(), supabaseAnonKey: String(process.env.SUPABASE_ANON_KEY || "").trim(),
  free: CFG.free, radius: CFG.radius, mock: process.env.MOCK === "1",
  google: process.env.GOOGLE_SIGNIN === "1" // turn on after setting up Google in Supabase
}));

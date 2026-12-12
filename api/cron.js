// Background search. Called every 15 minutes by Supabase (supabase/background.sql) and once a day by Vercel.
// Reads menus for places already found, refreshes old menus, then slowly searches boxes around the areas people use.
import { handler, send, fail, sweep } from "../lib/core.js";
export default handler(async (req, res) => {
  const want = process.env.CRON_SECRET;
  if (!want || (req.headers.authorization || "") !== "Bearer " + want) fail(401, "No.");
  send(res, 200, await sweep(22000));
});

-- Cravings background search: every 15 minutes, Supabase pokes the app so it keeps
-- finding restaurants (free) around the areas people use.
--
-- Before running:
--   1. In Vercel → Settings → Environment Variables, make sure CRON_SECRET is set
--      (any long made-up password, letters and numbers only), then Redeploy.
--   2. Below, replace PASTE_CRON_SECRET_HERE with that same value. Keep the quotes.
-- Then paste all of this into Supabase → SQL Editor → Run. Safe to run again.

create extension if not exists pg_cron;
create extension if not exists pg_net;

select cron.unschedule(jobid) from cron.job where jobname = 'cravings-background-search';

select cron.schedule(
  'cravings-background-search',
  '*/15 * * * *',
  $$
  select net.http_get(
    url := 'https://cravings-tan.vercel.app/api/cron',
    headers := jsonb_build_object('Authorization', 'Bearer PASTE_CRON_SECRET_HERE'),
    timeout_milliseconds := 30000
  );
  $$
);

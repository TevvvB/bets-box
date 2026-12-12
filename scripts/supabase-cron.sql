-- Schedule the bet lifecycle clock on Supabase. Do not run this until the
-- Vercel URL exists. Enable the pg_cron and pg_net extensions in the Supabase
-- dashboard (Database → Extensions) before running it.
--
-- Replace both placeholders, then paste this into the Supabase SQL editor.
--   SITE_URL     production origin, no trailing slash
--   CRON_SECRET  the same value as the Vercel CRON_SECRET env var
--
-- The app accepts the secret only as:
--   Authorization: Bearer <CRON_SECRET>
-- GET /api/cron/step returns 401 for any other header or format.

select cron.schedule(
  'bets-box-step-every-minute',
  '* * * * *',
  $$
  select extensions.net.http_get(
    url := 'https://SITE_URL/api/cron/step',
    headers := jsonb_build_object(
      'Authorization', 'Bearer CRON_SECRET'
    )
  );
  $$
);

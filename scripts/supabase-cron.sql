-- Schedule the bet lifecycle clock on Supabase after the site has a URL.
-- On the hosted project, both extensions can be created from the session pooler.
-- net.http_get lives in the net schema. cron.schedule / cron.unschedule live in cron.
--
-- Replace both placeholders, then paste this into the Supabase SQL editor.
--   SITE_URL     production host, no scheme and no trailing slash
--   CRON_SECRET  the same value as the Vercel CRON_SECRET env var
--
-- The app accepts the secret only as:
--   Authorization: Bearer <CRON_SECRET>

create extension if not exists pg_cron;
create extension if not exists pg_net;

do $$
declare
  existing bigint;
begin
  select jobid into existing
  from cron.job
  where jobname = 'bets-box-step-every-minute';
  if existing is not null then
    perform cron.unschedule(existing);
  end if;
end $$;

select cron.schedule(
  'bets-box-step-every-minute',
  '* * * * *',
  $$
  select net.http_get(
    url := 'https://SITE_URL/api/cron/step',
    headers := jsonb_build_object(
      'Authorization', 'Bearer CRON_SECRET'
    )
  );
  $$
);

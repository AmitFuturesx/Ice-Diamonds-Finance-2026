-- Courier reminders: every 15 minutes Supabase calls the finance app, which sends
-- the half-hour reminders and marks an offer nobody answered for an hour ("להעביר לרובי").
--
-- The password is NOT in this file. Before running it, add it once in
-- Supabase > Project Settings > Vault, name: courier_secret, value: the same COURIER_SECRET as in Vercel.
-- The job reads it from Vault on every run.

create extension if not exists pg_cron;
create extension if not exists pg_net;

-- running this file twice is safe: the old job is replaced
select cron.unschedule(jobid) from cron.job where jobname = 'courier-tick';

select cron.schedule(
  'courier-tick',
  '*/15 * * * *',
  $job$
  select net.http_post(
    url := 'https://ice-diamonds-finance-2026.vercel.app/api/courier?a=tick',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'X-Courier-Secret', (select decrypted_secret from vault.decrypted_secrets where name = 'courier_secret')
    ),
    body := '{}'::jsonb
  );
  $job$
);

-- Run once in the Supabase SQL editor AFTER deploying the app.
-- Replace the two placeholders with your real values first:
--   <APP_URL>      e.g. https://clinic.floeai.dev
--   <CRON_SECRET>  the same value as the CRON_SECRET env var in Vercel
--
-- Needs the pg_cron and pg_net extensions (Database → Extensions → enable both).

select cron.schedule(
  'floeai-tick',
  '*/5 * * * *',
  $$
  select net.http_post(
    url := '<APP_URL>/api/cron/tick',
    headers := jsonb_build_object('x-cron-secret', '<CRON_SECRET>', 'content-type', 'application/json'),
    body := '{}'::jsonb,
    timeout_milliseconds := 25000
  );
  $$
);

-- Check it is scheduled:   select * from cron.job;
-- See recent runs:         select * from cron.job_run_details order by start_time desc limit 10;
-- Remove it:               select cron.unschedule('floeai-tick');

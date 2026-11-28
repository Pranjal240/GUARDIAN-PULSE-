-- Hand over continuous telemetry updates to the application's variable-cadence engine
-- so each patient updates on an independent human-activity schedule (3-10s) rather than
-- a single synchronous 5-second batch. Keep private.generate_readings() and
-- private.apply_monitor() intact for admin switches and test compatibility.

do $$ begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    if exists (select 1 from cron.job where jobname = 'gp-data-feed') then
      perform cron.unschedule('gp-data-feed');
    end if;
    if exists (select 1 from cron.job where jobname = 'gp-sample-activity') then
      perform cron.unschedule('gp-sample-activity');
    end if;
  end if;
end $$;

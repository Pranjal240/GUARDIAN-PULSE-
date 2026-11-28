-- Sample patients and activity, so the panels have something to show before real use.
-- Everything here belongs to ids starting "sample_" (addresses end in @sample.guardianpulse.invalid).
-- Nothing is called or texted: urgent alarms are only recorded as already resolved. Safe to run twice.
-- To remove all of it:
--   select cron.unschedule('gp-sample-activity');
--   delete from profiles where id like 'sample\_%';
--   delete from audit_log where performed_by_name = 'Sample care team';

insert into profiles (id, email, name, role, monitor_enabled, monitor_enabled_at, last_active, created_at)
select 'sample_' || n, 'patient' || n || '@sample.guardianpulse.invalid', name, 'patient', n <= 5,
  case when n <= 5 then now() - interval '1 hour' end, now() - make_interval(mins => n), now() - make_interval(days => n * 4)
from (values (1, 'Asha Verma'), (2, 'Rohan Iyer'), (3, 'Meera Nair'), (4, 'Kabir Singh'), (5, 'Ananya Das'), (6, 'Vikram Rao')) as v(n, name)
on conflict do nothing;

create or replace function private.sample_alert(p_at timestamptz, p_open boolean) returns void
language plpgsql security definer set search_path = public as $$
declare who profiles; kind text; done timestamptz;
  kinds text[] := array['support_request', 'panic', 'general', 'parkinson', 'cardiac', 'emergency_sos', 'seizure'];
begin
  select * into who from profiles where id like 'sample\_%' order by random() limit 1;
  if who.id is null then return; end if;
  -- an open one is never urgent, so nobody is ever called about it
  kind := kinds[1 + floor(random() * (case when p_open then 3 else 7 end))::int];
  done := case when p_open then null else least(now(), p_at + make_interval(mins => 2 + floor(random() * 22)::int)) end;
  insert into alerts (patient_id, type, status, created_at, resolved_at)
  values (who.id, kind, case when p_open then 'active' else 'resolved' end, p_at, done);
  if done is not null then
    insert into audit_log (action, performed_by_name, target_user_id, target_user_name, details, created_at)
    values ('alert_resolved', 'Sample care team', who.id, who.name, 'Alert marked safe', done);
  end if;
end $$;

-- keeps things moving: closes old sample alerts and adds one when it has been quiet
create or replace function private.sample_tick() returns void
language plpgsql security definer set search_path = public as $$
begin
  update alerts set status = 'resolved', resolved_at = now()
    where patient_id like 'sample\_%' and status = 'active' and created_at < now() - interval '40 minutes';
  update profiles set last_active = now() - make_interval(mins => floor(random() * 9)::int) where id like 'sample\_%' and monitor_enabled;
  if not exists (select 1 from alerts where patient_id like 'sample\_%' and created_at > now() - interval '2 hours') then
    perform private.sample_alert(now(), true);
  end if;
end $$;

revoke execute on function private.sample_alert(timestamptz, boolean), private.sample_tick() from public;

do $$
declare i int;
begin
  if not exists (select 1 from alerts where patient_id like 'sample\_%') then
    for i in 1..70 loop perform private.sample_alert(now() - random() * interval '30 days', false); end loop;
    for i in 1..5 loop perform private.sample_alert(now() - random() * interval '10 hours', false); end loop;
    perform private.sample_alert(now() - interval '12 minutes', true);
    insert into chat_messages (patient_id, sender, sender_id, body, created_at) values
      ('sample_2', 'patient', 'sample_2', 'I felt dizzy after my walk.', now() - interval '25 minutes'),
      ('sample_2', 'support', null, 'Sit down and drink some water. How is it now?', now() - interval '22 minutes'),
      ('sample_3', 'patient', 'sample_3', 'Can I take my evening medicine early today?', now() - interval '3 hours');
  end if;
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    perform cron.schedule('gp-sample-activity', '*/20 * * * *', 'select private.sample_tick()');
  end if;
end $$;

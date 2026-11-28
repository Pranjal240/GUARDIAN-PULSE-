-- Guardian Pulse: tables, access rules, privileged actions and the data feed.
-- Sign-in is Clerk (third-party auth): auth.jwt()->>'sub' is the Clerk user id.
-- Browsers can only do what is granted here. Profiles are created by the Next.js server (secret key).

-- ─── tables ────────────────────────────────────────────────────────────────
create table profiles (
  id text primary key,
  email text,
  name text not null default 'User',
  avatar_url text,
  phone text check (length(phone) <= 40),
  emergency_contact text check (length(emergency_contact) <= 120),
  role text not null default 'patient' check (role in ('patient', 'doctor', 'admin', 'pending')),
  monitor_enabled boolean not null default false,
  monitor_enabled_at timestamptz,
  needs_support boolean not null default false,
  camera_active boolean not null default false,
  last_location jsonb,
  last_active timestamptz,
  mode text not null default 'normal' check (mode in ('normal', 'sleep', 'parkinson')),
  bpm_low int not null default 50 check (bpm_low between 30 and 70),
  bpm_high int not null default 130 check (bpm_high between 100 and 180),
  created_at timestamptz not null default now()
);
create unique index profiles_email_key on profiles (lower(email));

-- Latest value of every vital, one row per patient.
-- Real hardware writes here (secret key) with source = 'device'.
create table vitals (
  patient_id text primary key references profiles on delete cascade on update cascade,
  bpm int, spo2 int, hrv int, stress int, body_temp numeric(4,1), resp_rate int,
  bp_sys int, bp_dia int, heart_rhythm int, tremor_score int, seizure_risk int,
  gait_stability int, panic_score int,
  source text not null default 'device' check (source in ('device', 'generated')),
  updated_at timestamptz not null default now()
);

create table ecg_readings (
  id bigint generated always as identity primary key,
  patient_id text not null references profiles on delete cascade on update cascade,
  recorded_at timestamptz not null default now(),
  bpm int not null,
  voltage real,
  rr_intervals int[],
  motion jsonb,
  is_anomaly boolean not null default false,
  source text not null default 'device' check (source in ('device', 'generated'))
);
create index ecg_patient_time on ecg_readings (patient_id, recorded_at desc);
create index ecg_generated_age on ecg_readings (recorded_at) where source = 'generated';

create table alerts (
  id uuid primary key default gen_random_uuid(),
  patient_id text not null references profiles on delete cascade on update cascade,
  type text not null default 'general' check (type in
    ('cardiac', 'seizure', 'panic', 'parkinson', 'ptsd', 'support_request', 'emergency_sos', 'general')),
  status text not null default 'active' check (status in ('active', 'resolved')),
  timeline jsonb not null default '[]',
  created_at timestamptz not null default now(),
  resolved_at timestamptz,
  resolved_by text
);
create index alerts_status_time on alerts (status, created_at desc);
create index alerts_patient_time on alerts (patient_id, created_at desc);

create table chat_messages (
  id bigint generated always as identity primary key,
  patient_id text not null references profiles on delete cascade on update cascade,
  sender text not null check (sender in ('patient', 'support', 'system', 'ai')),
  sender_id text,
  body text not null check (length(body) <= 4000),
  -- compressed image as a data URL; kept under the realtime payload limit
  media_url text check (length(media_url) <= 900000),
  read boolean not null default false,
  created_at timestamptz not null default now()
);
create index chat_patient_time on chat_messages (patient_id, created_at);

create table admin_requests (
  user_id text primary key references profiles on delete cascade on update cascade,
  email text,
  name text,
  avatar_url text,
  requested_role text not null default 'admin' check (requested_role in ('admin', 'doctor')),
  status text not null default 'pending' check (status in ('pending', 'approved', 'rejected')),
  requested_at timestamptz not null default now(),
  reviewed_by text,
  reviewed_at timestamptz
);

create table audit_log (
  id bigint generated always as identity primary key,
  action text not null,
  performed_by text,
  performed_by_name text,
  target_user_id text,
  target_user_name text,
  details text,
  created_at timestamptz not null default now()
);

create table doctor_assignments (
  doctor_id text not null references profiles on delete cascade on update cascade,
  patient_id text not null references profiles on delete cascade on update cascade,
  created_at timestamptz not null default now(),
  primary key (doctor_id, patient_id)
);

create table doctor_notes (
  id bigint generated always as identity primary key,
  patient_id text not null references profiles on delete cascade on update cascade,
  author_id text not null,
  author_name text,
  note text not null check (length(note) between 1 and 4000),
  created_at timestamptz not null default now()
);

create table medications (
  id bigint generated always as identity primary key,
  patient_id text not null references profiles on delete cascade on update cascade,
  name text not null check (length(name) between 1 and 120),
  dosage text check (length(dosage) <= 200),
  time_of_day text check (length(time_of_day) <= 40),
  last_taken_on date,
  created_by text not null,
  created_at timestamptz not null default now()
);

-- WebRTC hand-shake for the SOS camera.
create table camera_signals (
  id bigint generated always as identity primary key,
  patient_id text not null references profiles on delete cascade on update cascade,
  session_id text not null,
  sender text not null check (sender in ('patient', 'viewer')),
  kind text not null check (kind in ('join', 'offer', 'answer', 'candidate', 'frame')),
  payload jsonb not null check (length(payload::text) <= 20000),
  created_at timestamptz not null default now()
);
create index camera_patient on camera_signals (patient_id, id);

-- ─── who is asking ─────────────────────────────────────────────────────────
create schema private;

create function private.uid() returns text language sql stable as
$$ select auth.jwt() ->> 'sub' $$;

create function private.my_role() returns text language sql stable security definer set search_path = public as
$$ select role from profiles where id = private.uid() $$;

create function private.is_admin() returns boolean language sql stable security definer set search_path = public as
$$ select coalesce(private.my_role() = 'admin', false) $$;

create function private.doctor_of(p_patient text) returns boolean language sql stable security definer set search_path = public as
$$ select coalesce(private.my_role() = 'doctor', false) and exists (
     select 1 from doctor_assignments where doctor_id = private.uid() and patient_id = p_patient) $$;

create function private.is_staff_of(p_patient text) returns boolean language sql stable security definer set search_path = public as
$$ select private.is_admin() or private.doctor_of(p_patient) $$;

create function private.can_access(p_patient text) returns boolean language sql stable security definer set search_path = public as
$$ select coalesce(p_patient = private.uid(), false) or private.is_staff_of(p_patient) $$;

create function private.require_admin() returns void language plpgsql security definer set search_path = public as
$$ begin if not private.is_admin() then raise exception 'admin only' using errcode = '42501'; end if; end $$;

create function private.require_staff_of(p_patient text) returns void language plpgsql security definer set search_path = public as
$$ begin if not private.is_staff_of(p_patient) then raise exception 'not allowed' using errcode = '42501'; end if; end $$;

create function private.audit(p_action text, p_target text, p_details text) returns void
language sql security definer set search_path = public as $$
  insert into audit_log (action, performed_by, performed_by_name, target_user_id, target_user_name, details)
  values (p_action, private.uid(), (select name from profiles where id = private.uid()),
          p_target, (select name from profiles where id = p_target), p_details)
$$;

-- ─── data feed ─────────────────────────────────────────────────────────────
create function private.drift(prev numeric, base numeric, lo numeric, hi numeric, step numeric default 1)
returns numeric language sql volatile as $$
  select greatest(lo, least(hi,
    coalesce(prev, base) + (random() - 0.5) * 2 * step + (base - coalesce(prev, base)) * 0.08))
$$;

-- Fills vitals for patients whose monitor is ON and who have no real hardware data.
-- Delete the 'gp-data-feed' cron job once every account has a device.
create function private.generate_readings(p_patient text default null) returns void
language plpgsql security definer set search_path = public as $$
declare
  p record;
  v vitals;
  h int;
  new_bpm int;
begin
  for p in select id from profiles where monitor_enabled and (p_patient is null or id = p_patient) loop
    -- an account with real readings never receives generated ones
    if exists (select 1 from vitals where patient_id = p.id and source = 'device')
       or exists (select 1 from ecg_readings where patient_id = p.id and source = 'device') then
      continue;
    end if;

    select * into v from vitals where patient_id = p.id;
    h := hashtext(p.id) & 2147483647;
    new_bpm := round(private.drift(v.bpm, 68 + h % 12, 55, 100, 2));

    insert into vitals as t (patient_id, bpm, spo2, hrv, stress, body_temp, resp_rate, bp_sys, bp_dia,
      heart_rhythm, tremor_score, seizure_risk, gait_stability, panic_score, source, updated_at)
    values (p.id, new_bpm,
      round(private.drift(v.spo2, 96 + h % 4, 94, 100)),
      round(private.drift(v.hrv, 36 + h % 20, 30, 65)),
      round(private.drift(v.stress, 18 + h % 22, 10, 60)),
      round(private.drift(v.body_temp, 97.8 + (h % 12) * 0.1, 97.5, 99.2, 0.1), 1),
      round(private.drift(v.resp_rate, 14 + h % 5, 12, 20)),
      round(private.drift(v.bp_sys, 112 + h % 16, 105, 135)),
      round(private.drift(v.bp_dia, 70 + h % 12, 65, 88)),
      round(private.drift(v.heart_rhythm, 85 + h % 12, 78, 98)),
      round(private.drift(v.tremor_score, 4 + h % 10, 2, 25)),
      round(private.drift(v.seizure_risk, 3 + h % 8, 2, 20)),
      round(private.drift(v.gait_stability, 82 + h % 14, 75, 98)),
      round(private.drift(v.panic_score, 8 + h % 16, 5, 35)),
      'generated', now())
    on conflict (patient_id) do update set
      bpm = excluded.bpm, spo2 = excluded.spo2, hrv = excluded.hrv, stress = excluded.stress,
      body_temp = excluded.body_temp, resp_rate = excluded.resp_rate, bp_sys = excluded.bp_sys,
      bp_dia = excluded.bp_dia, heart_rhythm = excluded.heart_rhythm, tremor_score = excluded.tremor_score,
      seizure_risk = excluded.seizure_risk, gait_stability = excluded.gait_stability,
      panic_score = excluded.panic_score, source = 'generated', updated_at = now();

    insert into ecg_readings (patient_id, bpm, voltage, rr_intervals, motion, is_anomaly, source)
    values (p.id, new_bpm, 0.8 + random() * 0.4,
      array(select round(60000.0 / new_bpm + (random() - 0.5) * 80)::int from generate_series(1, 5)),
      jsonb_build_object('accelX', round((random() * 0.5 - 0.25)::numeric, 3),
                         'accelY', round((random() * 0.3 - 0.15)::numeric, 3),
                         'accelZ', round((9.7 + random() * 0.2)::numeric, 3)),
      new_bpm > 100 or new_bpm < 55, 'generated');
  end loop;

  if p_patient is null then
    delete from ecg_readings where source = 'generated' and recorded_at < now() - interval '24 hours';
  end if;
end $$;

create function private.apply_monitor(p_patient text, p_enabled boolean) returns void
language plpgsql security definer set search_path = public as $$
begin
  update profiles set monitor_enabled = p_enabled,
    monitor_enabled_at = case when p_enabled then now() end
  where id = p_patient;
  if not found then raise exception 'unknown patient'; end if;

  if p_enabled then
    perform private.generate_readings(p_patient);
  else
    delete from vitals where patient_id = p_patient and source = 'generated';
    delete from ecg_readings where patient_id = p_patient and source = 'generated';
  end if;
end $$;

-- ─── privileged actions (the only way to change access, monitors and alerts) ─
create function set_monitor(p_patient text, p_enabled boolean) returns void
language plpgsql security definer set search_path = public as $$
begin
  perform private.require_admin();
  perform private.apply_monitor(p_patient, p_enabled);
  perform private.audit(case when p_enabled then 'monitor_enabled' else 'monitor_disabled' end, p_patient,
    case when p_enabled then 'Monitoring switched on' else 'Monitoring switched off' end);
end $$;

create function set_all_monitors(p_enabled boolean) returns int
language plpgsql security definer set search_path = public as $$
declare p record; n int := 0;
begin
  perform private.require_admin();
  for p in select id from profiles where role = 'patient' loop
    perform private.apply_monitor(p.id, p_enabled);
    n := n + 1;
  end loop;
  perform private.audit(case when p_enabled then 'monitor_enabled' else 'monitor_disabled' end, null,
    format('Monitoring switched %s for all %s patients', case when p_enabled then 'on' else 'off' end, n));
  return n;
end $$;

create function create_help_request(p_kind text) returns uuid
language plpgsql security definer set search_path = public as $$
declare me text := private.uid(); existing uuid; new_id uuid; sos boolean := p_kind = 'emergency_sos';
begin
  if p_kind not in ('support_request', 'emergency_sos') then raise exception 'unknown request'; end if;
  if not exists (select 1 from profiles where id = me) then raise exception 'not allowed' using errcode = '42501'; end if;
  perform pg_advisory_xact_lock(hashtext(me));
  update profiles set needs_support = true where id = me;

  select id into existing from alerts
  where patient_id = me and type = p_kind and status = 'active' and created_at > now() - interval '2 minutes'
  limit 1;
  if existing is not null then return existing; end if;

  insert into alerts (patient_id, type, timeline) values (me, p_kind, jsonb_build_array(
    jsonb_build_object('step', case when sos then 'Emergency SOS triggered' else 'Support requested' end, 'at', now()),
    jsonb_build_object('step', 'Care team notified', 'at', now())))
  returning id into new_id;

  insert into chat_messages (patient_id, sender, sender_id, body) values (me, 'patient', me,
    case when sos then '🚨 EMERGENCY SOS — immediate assistance required.'
         else '🆘 I need medical support. Please assist.' end);
  return new_id;
end $$;

create function resolve_alert(p_alert uuid) returns void
language plpgsql security definer set search_path = public as $$
declare who text;
begin
  select patient_id into who from alerts where id = p_alert;
  perform private.require_staff_of(who);
  update alerts set status = 'resolved', resolved_at = now(), resolved_by = private.uid(),
    timeline = timeline || jsonb_build_array(jsonb_build_object('step', 'Resolved', 'at', now()))
  where id = p_alert and status = 'active';
  if found then perform private.audit('alert_resolved', who, 'Alert marked safe'); end if;
end $$;

create function end_support(p_patient text) returns void
language plpgsql security definer set search_path = public as $$
begin
  perform private.require_staff_of(p_patient);
  update profiles set needs_support = false where id = p_patient;
  update alerts set status = 'resolved', resolved_at = now(), resolved_by = private.uid()
  where patient_id = p_patient and type = 'support_request' and status = 'active';
  insert into chat_messages (patient_id, sender, sender_id, body)
  values (p_patient, 'system', private.uid(), 'Support session marked as resolved.');
  perform private.audit('support_ended', p_patient, 'Support session closed');
end $$;

create function review_request(p_user text, p_approve boolean) returns void
language plpgsql security definer set search_path = public as $$
declare wanted text;
begin
  perform private.require_admin();
  update admin_requests set status = case when p_approve then 'approved' else 'rejected' end,
    reviewed_by = private.uid(), reviewed_at = now()
  where user_id = p_user and status = 'pending'
  returning requested_role into wanted;
  if wanted is null then raise exception 'no pending request'; end if;
  update profiles set role = case when p_approve then wanted else 'patient' end where id = p_user;
  perform private.audit(case when p_approve then 'admin_request_approved' else 'admin_request_rejected' end,
    p_user, format('%s %s access', case when p_approve then 'Approved' else 'Declined' end, wanted));
end $$;

create function set_role(p_user text, p_role text) returns void
language plpgsql security definer set search_path = public as $$
begin
  perform private.require_admin();
  if p_role not in ('patient', 'doctor', 'admin') then raise exception 'unknown role'; end if;
  if p_user = private.uid() then raise exception 'you cannot change your own access'; end if;
  -- must match SUPER_ADMIN_EMAIL in src/lib/roles.ts
  if exists (select 1 from profiles where id = p_user and lower(email) = 'pranjalmishra2409@gmail.com') then
    raise exception 'this account is protected';
  end if;
  update profiles set role = p_role where id = p_user;
  if not found then raise exception 'unknown user'; end if;
  if p_role <> 'doctor' then delete from doctor_assignments where doctor_id = p_user; end if;
  update admin_requests set status = case when requested_role = p_role then 'approved' else 'rejected' end,
    reviewed_by = private.uid(), reviewed_at = now() where user_id = p_user;
  perform private.audit('role_changed', p_user, 'Access set to ' || p_role);
end $$;

create function assign_doctor(p_doctor text, p_patient text, p_assigned boolean) returns void
language plpgsql security definer set search_path = public as $$
begin
  perform private.require_admin();
  if p_assigned then
    if not exists (select 1 from profiles where id = p_doctor and role = 'doctor') then raise exception 'not a doctor'; end if;
    insert into doctor_assignments values (p_doctor, p_patient) on conflict do nothing;
  else
    delete from doctor_assignments where doctor_id = p_doctor and patient_id = p_patient;
  end if;
  perform private.audit(case when p_assigned then 'doctor_assigned' else 'doctor_unassigned' end, p_patient,
    format('%s %s', (select name from profiles where id = p_doctor),
      case when p_assigned then 'assigned' else 'removed' end));
end $$;

create function update_patient_settings(p_patient text, p_mode text, p_low int, p_high int) returns void
language plpgsql security definer set search_path = public as $$
begin
  perform private.require_staff_of(p_patient);
  update profiles set mode = p_mode, bpm_low = p_low, bpm_high = p_high where id = p_patient;
  perform private.audit('settings_updated', p_patient, format('Mode %s, critical below %s or above %s bpm', p_mode, p_low, p_high));
end $$;

-- ─── grants: start from nothing, then allow exactly what the browser needs ──
revoke all on all tables in schema public from anon, authenticated;
revoke execute on all functions in schema public from public, anon;
revoke execute on all functions in schema private from public;

grant usage on schema private to authenticated;
grant execute on function private.uid(), private.my_role(), private.is_admin(), private.doctor_of(text),
  private.is_staff_of(text), private.can_access(text) to authenticated;
grant execute on function set_monitor(text, boolean), set_all_monitors(boolean), create_help_request(text),
  resolve_alert(uuid), end_support(text), review_request(text, boolean), set_role(text, text),
  assign_doctor(text, text, boolean), update_patient_settings(text, text, int, int) to authenticated;

grant select on profiles, vitals, ecg_readings, alerts, chat_messages, admin_requests, audit_log,
  doctor_assignments, doctor_notes, medications, camera_signals to authenticated;
grant update (phone, emergency_contact, needs_support, camera_active, last_location, last_active) on profiles to authenticated;
grant insert (patient_id, sender, sender_id, body, media_url), update (read), delete on chat_messages to authenticated;
grant insert (patient_id, author_id, author_name, note), delete on doctor_notes to authenticated;
grant insert (patient_id, name, dosage, time_of_day, created_by), update (last_taken_on), delete on medications to authenticated;
grant insert (patient_id, session_id, sender, kind, payload), delete on camera_signals to authenticated;

-- ─── row level security ────────────────────────────────────────────────────
alter table profiles enable row level security;
alter table vitals enable row level security;
alter table ecg_readings enable row level security;
alter table alerts enable row level security;
alter table chat_messages enable row level security;
alter table admin_requests enable row level security;
alter table audit_log enable row level security;
alter table doctor_assignments enable row level security;
alter table doctor_notes enable row level security;
alter table medications enable row level security;
alter table camera_signals enable row level security;

create policy read on profiles for select to authenticated using (private.can_access(id));
create policy own_update on profiles for update to authenticated
  using (id = private.uid()) with check (id = private.uid());

create policy read on vitals for select to authenticated using (private.can_access(patient_id));
create policy read on ecg_readings for select to authenticated using (private.can_access(patient_id));
create policy read on alerts for select to authenticated using (private.can_access(patient_id));

create policy read on chat_messages for select to authenticated using (private.can_access(patient_id));
create policy send on chat_messages for insert to authenticated with check (
  sender_id = private.uid() and (
    (patient_id = private.uid() and sender in ('patient', 'system'))
    or (private.is_staff_of(patient_id) and sender in ('support', 'system'))));
create policy mark_read on chat_messages for update to authenticated using (private.can_access(patient_id));
create policy clear on chat_messages for delete to authenticated using (private.is_admin());

create policy read on admin_requests for select to authenticated using (user_id = private.uid() or private.is_admin());
create policy read on audit_log for select to authenticated using (private.is_admin());
create policy read on doctor_assignments for select to authenticated
  using (doctor_id = private.uid() or private.is_admin());

create policy read on doctor_notes for select to authenticated using (private.is_staff_of(patient_id));
create policy write on doctor_notes for insert to authenticated
  with check (author_id = private.uid() and private.is_staff_of(patient_id));
create policy remove on doctor_notes for delete to authenticated using (author_id = private.uid() or private.is_admin());

create policy read on medications for select to authenticated using (private.can_access(patient_id));
create policy prescribe on medications for insert to authenticated
  with check (created_by = private.uid() and private.is_staff_of(patient_id));
create policy take on medications for update to authenticated using (patient_id = private.uid());
create policy remove on medications for delete to authenticated using (private.is_staff_of(patient_id));

create policy read on camera_signals for select to authenticated using (private.can_access(patient_id));
create policy send on camera_signals for insert to authenticated with check (
  (sender = 'patient' and patient_id = private.uid()) or (sender = 'viewer' and private.is_staff_of(patient_id)));
create policy remove on camera_signals for delete to authenticated using (private.can_access(patient_id));

-- ─── live updates and the 5-second feed (present on hosted Supabase) ───────
do $$ begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    alter publication supabase_realtime add table profiles, vitals, ecg_readings, alerts, chat_messages,
      admin_requests, audit_log, doctor_assignments, doctor_notes, medications, camera_signals;
  end if;
  if exists (select 1 from pg_available_extensions where name = 'pg_cron') then
    create extension if not exists pg_cron;
    perform cron.schedule('gp-data-feed', '5 seconds', 'select private.generate_readings()');
    perform cron.schedule('gp-cron-log-cleanup', '17 3 * * *',
      'delete from cron.job_run_details where end_time < now() - interval ''1 day''');
  end if;
end $$;

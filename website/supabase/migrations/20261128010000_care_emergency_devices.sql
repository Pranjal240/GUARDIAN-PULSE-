-- Care links chosen by patients and doctors, emergency contacts, medical-kit keys,
-- and the list of who must be told when an emergency is raised.

-- ─── tables ────────────────────────────────────────────────────────────────
create table care_invites (
  id bigint generated always as identity primary key,
  doctor_id text not null references profiles on delete cascade on update cascade,
  patient_email text not null check (patient_email = lower(patient_email) and length(patient_email) between 5 and 254),
  status text not null default 'pending' check (status in ('pending', 'accepted', 'declined', 'cancelled')),
  created_at timestamptz not null default now(),
  answered_at timestamptz
);
create unique index care_invites_open on care_invites (doctor_id, patient_email) where status = 'pending';

create table emergency_contacts (
  id bigint generated always as identity primary key,
  patient_id text not null references profiles on delete cascade on update cascade,
  name text not null check (length(name) between 1 and 80),
  relation text check (length(relation) <= 40),
  phone text not null check (phone ~ '^\+?[0-9][0-9 ()-]{5,18}[0-9]$'),
  priority int not null default 1 check (priority between 1 and 9),
  created_at timestamptz not null default now()
);
create index contacts_patient on emergency_contacts (patient_id, priority);

create table devices (
  id bigint generated always as identity primary key,
  patient_id text not null references profiles on delete cascade on update cascade,
  name text not null check (length(name) between 1 and 60),
  -- only a fingerprint of the key is kept; the key itself is shown once
  key_hash text not null unique,
  created_at timestamptz not null default now(),
  last_seen_at timestamptz,
  revoked_at timestamptz
);
create index devices_patient on devices (patient_id);

create table notifications (
  id bigint generated always as identity primary key,
  alert_id uuid not null references alerts on delete cascade,
  patient_id text not null references profiles on delete cascade on update cascade,
  channel text not null check (channel in ('app', 'call', 'sms')),
  audience text not null check (audience in ('doctor', 'admin', 'contact')),
  name text not null,
  phone text,
  status text not null default 'queued' check (status in ('queued', 'sending', 'sent', 'failed', 'not_connected')),
  detail text,
  created_at timestamptz not null default now(),
  sent_at timestamptz
);
create index notifications_alert on notifications (alert_id);
create index notifications_patient on notifications (patient_id, created_at desc);

create function private.limit_contacts() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  perform pg_advisory_xact_lock(hashtext('contacts:' || new.patient_id));
  if (select count(*) from emergency_contacts where patient_id = new.patient_id) >= 5 then
    raise exception 'at most 5 emergency contacts';
  end if;
  return new;
end $$;
create trigger limit_contacts before insert on emergency_contacts for each row execute function private.limit_contacts();

-- Every emergency, however it was raised: tell the doctors and admins, queue calls and texts.
create function private.tell_people() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.type not in ('emergency_sos', 'cardiac', 'seizure') or new.status <> 'active' then return new; end if;

  with staff as (
    select p.name, p.phone, 'doctor' as audience from doctor_assignments a join profiles p on p.id = a.doctor_id
      where a.patient_id = new.patient_id and p.role = 'doctor'
    union all
    select name, phone, 'admin' from profiles where role = 'admin' and id <> new.patient_id
  )
  insert into notifications (alert_id, patient_id, channel, audience, name, phone, status, sent_at)
    select new.id, new.patient_id, 'app', audience, name, null, 'sent', now() from staff
    union all
    select new.id, new.patient_id, 'sms', audience, name, phone, 'queued', null from staff where coalesce(trim(phone), '') <> '';

  insert into notifications (alert_id, patient_id, channel, audience, name, phone)
    select new.id, new.patient_id, c.channel, 'contact', e.name, e.phone
    from emergency_contacts e cross join (values ('call'), ('sms')) as c(channel)
    where e.patient_id = new.patient_id
    order by e.priority, e.id;
  return new;
end $$;
create trigger tell_people after insert on alerts for each row execute function private.tell_people();

create function private.my_email() returns text language sql stable security definer set search_path = public as
$$ select lower(email) from profiles where id = private.uid() $$;

-- ─── care team ─────────────────────────────────────────────────────────────
create function choose_doctor(p_email text) returns text
language plpgsql security definer set search_path = public as $$
declare d profiles; me text := private.uid();
begin
  if not exists (select 1 from profiles where id = me) then raise exception 'not allowed' using errcode = '42501'; end if;
  select * into d from profiles where lower(email) = lower(trim(p_email)) and role in ('doctor', 'admin') and id <> me;
  if d.id is null then raise exception 'no doctor account uses that email'; end if;
  insert into doctor_assignments (doctor_id, patient_id) values (d.id, me) on conflict do nothing;
  perform private.audit('doctor_chosen', me, 'Chose ' || d.name);
  return d.name;
end $$;

create function remove_doctor(p_doctor text) returns void
language plpgsql security definer set search_path = public as $$
begin
  delete from doctor_assignments where doctor_id = p_doctor and patient_id = private.uid();
  if found then perform private.audit('doctor_unassigned', private.uid(), 'Patient removed a doctor'); end if;
end $$;

create function my_care_team() returns table (doctor_id text, name text, email text, avatar_url text, since timestamptz)
language sql stable security definer set search_path = public as $$
  select p.id, p.name, p.email, p.avatar_url, a.created_at
  from doctor_assignments a join profiles p on p.id = a.doctor_id
  where a.patient_id = private.uid() order by a.created_at
$$;

create function invite_patient(p_email text) returns bigint
language plpgsql security definer set search_path = public as $$
declare me text := private.uid(); who text := lower(trim(p_email)); found_id bigint;
begin
  if coalesce(private.my_role() not in ('doctor', 'admin'), true) then raise exception 'doctors only' using errcode = '42501'; end if;
  if who !~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$' then raise exception 'enter a valid email'; end if;
  if who = private.my_email() then raise exception 'that is your own email'; end if;
  if exists (select 1 from doctor_assignments a join profiles p on p.id = a.patient_id
             where a.doctor_id = me and lower(p.email) = who) then raise exception 'already your patient'; end if;
  select id into found_id from care_invites where doctor_id = me and patient_email = who and status = 'pending';
  if found_id is not null then return found_id; end if;
  if (select count(*) from care_invites where doctor_id = me and status = 'pending') >= 50 then raise exception 'too many open invitations'; end if;
  insert into care_invites (doctor_id, patient_email) values (me, who) returning id into found_id;
  perform private.audit('patient_invited', (select id from profiles where lower(email) = who), 'Invitation sent to ' || who);
  return found_id;
end $$;

create function my_invites() returns table (id bigint, doctor_name text, doctor_email text, created_at timestamptz)
language sql stable security definer set search_path = public as $$
  select i.id, p.name, p.email, i.created_at
  from care_invites i join profiles p on p.id = i.doctor_id
  where i.patient_email = private.my_email() and i.status = 'pending' and p.role in ('doctor', 'admin')
  order by i.created_at desc
$$;

create function answer_invite(p_id bigint, p_accept boolean) returns void
language plpgsql security definer set search_path = public as $$
declare inv care_invites; me text := private.uid();
begin
  select * into inv from care_invites where id = p_id and status = 'pending' and patient_email = private.my_email() for update;
  if inv.id is null then raise exception 'not allowed' using errcode = '42501'; end if;
  update care_invites set status = case when p_accept then 'accepted' else 'declined' end, answered_at = now() where id = p_id;
  if p_accept and exists (select 1 from profiles where id = inv.doctor_id and role in ('doctor', 'admin')) then
    insert into doctor_assignments (doctor_id, patient_id) values (inv.doctor_id, me) on conflict do nothing;
    perform private.audit('doctor_chosen', me, 'Accepted an invitation');
  end if;
end $$;

create function cancel_invite(p_id bigint) returns void
language plpgsql security definer set search_path = public as $$
begin
  update care_invites set status = 'cancelled', answered_at = now()
  where id = p_id and status = 'pending' and (doctor_id = private.uid() or private.is_admin());
  if not found then raise exception 'not allowed' using errcode = '42501'; end if;
end $$;

-- ─── emergencies and details ───────────────────────────────────────────────
create function cancel_my_alert(p_alert uuid) returns void
language plpgsql security definer set search_path = public as $$
declare me text := private.uid();
begin
  update alerts set status = 'resolved', resolved_at = now(), resolved_by = me,
    timeline = timeline || jsonb_build_array(jsonb_build_object('step', 'Marked safe by the patient', 'at', now()))
  where id = p_alert and patient_id = me and status = 'active';
  if not found then raise exception 'not allowed' using errcode = '42501'; end if;
  update profiles set needs_support = false where id = me
    and not exists (select 1 from alerts where patient_id = me and status = 'active' and type in ('support_request', 'emergency_sos'));
  perform private.audit('alert_resolved', me, 'Patient marked themself safe');
end $$;

create function admin_update_profile(p_user text, p_name text, p_phone text) returns void
language plpgsql security definer set search_path = public as $$
begin
  perform private.require_admin();
  if coalesce(length(trim(p_name)), 0) not between 1 and 80 then raise exception 'name must be 1 to 80 characters'; end if;
  update profiles set name = trim(p_name), phone = nullif(trim(p_phone), '') where id = p_user;
  if not found then raise exception 'unknown user'; end if;
  perform private.audit('profile_edited', p_user, 'Details updated');
end $$;

-- ─── medical kits ──────────────────────────────────────────────────────────
create function create_device(p_patient text, p_name text) returns text
language plpgsql security definer set search_path = public as $$
declare key text;
begin
  if not coalesce(p_patient = private.uid() or private.is_admin(), false) then raise exception 'not allowed' using errcode = '42501'; end if;
  if (select count(*) from devices where patient_id = p_patient and revoked_at is null) >= 5 then raise exception 'at most 5 connected devices'; end if;
  key := 'gp_' || replace(gen_random_uuid()::text, '-', '') || replace(gen_random_uuid()::text, '-', '');
  insert into devices (patient_id, name, key_hash) values (p_patient, trim(p_name), encode(sha256(convert_to(key, 'UTF8')), 'hex'));
  perform private.audit('device_connected', p_patient, 'Key created for ' || trim(p_name));
  return key;
end $$;

create function revoke_device(p_id bigint) returns void
language plpgsql security definer set search_path = public as $$
declare who text;
begin
  update devices set revoked_at = now()
  where id = p_id and revoked_at is null and (patient_id = private.uid() or private.is_admin())
  returning patient_id into who;
  if who is null then raise exception 'not allowed' using errcode = '42501'; end if;
  perform private.audit('device_removed', who, 'Device key removed');
end $$;

-- Called by the website's server with the key a kit sent. Never reachable from a browser.
create function device_ingest(p_key text, p_reading jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  d devices; p profiles; r jsonb := coalesce(p_reading, '{}');
  b int := round((r ->> 'bpm')::numeric);
  alarm text := r ->> 'alarm'; kind text; alert uuid; fresh boolean := false;
  lat numeric := (r #>> '{location,lat}')::numeric; lng numeric := (r #>> '{location,lng}')::numeric;
begin
  select * into d from devices where key_hash = encode(sha256(convert_to(coalesce(p_key, ''), 'UTF8')), 'hex') and revoked_at is null;
  if d.id is null then raise exception 'unknown device key' using errcode = '28000'; end if;
  select * into p from profiles where id = d.patient_id;
  if b is not null and b not between 20 and 260 then raise exception 'bpm out of range'; end if;
  update devices set last_seen_at = now() where id = d.id;

  if lat between -90 and 90 and lng between -180 and 180 then
    update profiles set last_location = jsonb_build_object('lat', lat, 'lng', lng, 'updatedAt', round(extract(epoch from now()) * 1000))
    where id = p.id;
  end if;

  if p.monitor_enabled and b is not null then
    -- real readings replace anything generated for this person
    delete from vitals where patient_id = p.id and source = 'generated';
    delete from ecg_readings where patient_id = p.id and source = 'generated';
    insert into vitals as v (patient_id, bpm, spo2, hrv, stress, body_temp, resp_rate, bp_sys, bp_dia,
      heart_rhythm, tremor_score, seizure_risk, gait_stability, panic_score, source, updated_at)
    values (p.id, b, round((r ->> 'spo2')::numeric), round((r ->> 'hrv')::numeric), round((r ->> 'stress')::numeric),
      (r ->> 'body_temp')::numeric, round((r ->> 'resp_rate')::numeric), round((r ->> 'bp_sys')::numeric),
      round((r ->> 'bp_dia')::numeric), round((r ->> 'heart_rhythm')::numeric), round((r ->> 'tremor_score')::numeric),
      round((r ->> 'seizure_risk')::numeric), round((r ->> 'gait_stability')::numeric), round((r ->> 'panic_score')::numeric),
      'device', now())
    on conflict (patient_id) do update set bpm = excluded.bpm,
      spo2 = coalesce(excluded.spo2, v.spo2), hrv = coalesce(excluded.hrv, v.hrv), stress = coalesce(excluded.stress, v.stress),
      body_temp = coalesce(excluded.body_temp, v.body_temp), resp_rate = coalesce(excluded.resp_rate, v.resp_rate),
      bp_sys = coalesce(excluded.bp_sys, v.bp_sys), bp_dia = coalesce(excluded.bp_dia, v.bp_dia),
      heart_rhythm = coalesce(excluded.heart_rhythm, v.heart_rhythm), tremor_score = coalesce(excluded.tremor_score, v.tremor_score),
      seizure_risk = coalesce(excluded.seizure_risk, v.seizure_risk), gait_stability = coalesce(excluded.gait_stability, v.gait_stability),
      panic_score = coalesce(excluded.panic_score, v.panic_score), source = 'device', updated_at = now();
    insert into ecg_readings (patient_id, bpm, voltage, is_anomaly, source)
    values (p.id, b, (r ->> 'voltage')::real, b < p.bpm_low or b > p.bpm_high, 'device');
    if b < p.bpm_low or b > p.bpm_high then alarm := coalesce(alarm, 'cardiac'); end if;
  end if;

  if alarm is not null then
    kind := case alarm when 'sos' then 'emergency_sos' when 'cardiac' then 'cardiac' when 'seizure' then 'seizure' when 'panic' then 'panic' end;
    if kind is null then raise exception 'unknown alarm'; end if;
    perform pg_advisory_xact_lock(hashtext(p.id));
    select id into alert from alerts where patient_id = p.id and type = kind and status = 'active' and created_at > now() - interval '10 minutes' limit 1;
    if alert is null then
      insert into alerts (patient_id, type, timeline) values (p.id, kind,
        jsonb_build_array(jsonb_build_object('step', 'Raised by ' || d.name, 'at', now()))) returning id into alert;
      fresh := true;
      if kind = 'emergency_sos' then update profiles set needs_support = true where id = p.id; end if;
    end if;
  end if;

  return jsonb_build_object('accepted', true, 'monitoring', p.monitor_enabled, 'alert', alert, 'new_alert', fresh);
end $$;

-- ─── grants: Supabase opens new objects to the browser by default, so close them first ──
revoke all on care_invites, emergency_contacts, devices, notifications from anon, authenticated;
revoke execute on function choose_doctor(text), remove_doctor(text), my_care_team(), invite_patient(text), my_invites(),
  answer_invite(bigint, boolean), cancel_invite(bigint), cancel_my_alert(uuid), admin_update_profile(text, text, text),
  create_device(text, text), revoke_device(bigint), device_ingest(text, jsonb) from public, anon, authenticated;
revoke execute on function private.limit_contacts(), private.tell_people(), private.my_email() from public;
grant execute on function private.my_email() to authenticated;
grant execute on function choose_doctor(text), remove_doctor(text), my_care_team(), invite_patient(text), my_invites(),
  answer_invite(bigint, boolean), cancel_invite(bigint), cancel_my_alert(uuid), admin_update_profile(text, text, text),
  create_device(text, text), revoke_device(bigint) to authenticated;
grant execute on function device_ingest(text, jsonb) to service_role;

grant select on care_invites, emergency_contacts, notifications to authenticated;
grant select (id, patient_id, name, created_at, last_seen_at, revoked_at) on devices to authenticated;
grant insert (patient_id, name, relation, phone, priority), update (name, relation, phone, priority), delete on emergency_contacts to authenticated;
grant all on care_invites, emergency_contacts, devices, notifications to service_role;

alter table care_invites enable row level security;
alter table emergency_contacts enable row level security;
alter table devices enable row level security;
alter table notifications enable row level security;

create policy read on care_invites for select to authenticated
  using (doctor_id = private.uid() or patient_email = private.my_email() or private.is_admin());
create policy read on emergency_contacts for select to authenticated using (private.can_access(patient_id));
create policy add on emergency_contacts for insert to authenticated with check (patient_id = private.uid() or private.is_admin());
create policy change on emergency_contacts for update to authenticated using (patient_id = private.uid() or private.is_admin());
create policy remove on emergency_contacts for delete to authenticated using (patient_id = private.uid() or private.is_admin());
create policy read on devices for select to authenticated using (private.can_access(patient_id));
create policy read on notifications for select to authenticated using (private.can_access(patient_id));

-- a patient may see who is linked to them, so their list updates live
drop policy read on doctor_assignments;
create policy read on doctor_assignments for select to authenticated
  using (doctor_id = private.uid() or patient_id = private.uid() or private.is_admin());

do $$ begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    alter publication supabase_realtime add table care_invites, emergency_contacts, devices, notifications;
  end if;
end $$;

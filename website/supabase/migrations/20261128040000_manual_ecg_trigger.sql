-- Manual ECG stream control (Doctor/Admin trigger) and Bluetooth sensor session sync.
alter table profiles add column if not exists ecg_stream_enabled boolean not null default false;
alter table profiles add column if not exists ecg_stream_started_at timestamptz;
alter table profiles add column if not exists ecg_sensor_at timestamptz;

create or replace function private.apply_monitor(p_patient text, p_enabled boolean) returns void
language plpgsql security definer set search_path = public as $$
begin
  update profiles set
    monitor_enabled = p_enabled,
    monitor_enabled_at = case when p_enabled then now() end,
    ecg_stream_enabled = case when p_enabled then ecg_stream_enabled else false end,
    ecg_stream_started_at = case when p_enabled then ecg_stream_started_at else null end,
    ecg_sensor_at = case when p_enabled then ecg_sensor_at else null end
  where id = p_patient;
  if not found then raise exception 'unknown patient'; end if;

  if p_enabled then
    perform private.generate_readings(p_patient);
  else
    delete from vitals where patient_id = p_patient and source = 'generated';
    delete from ecg_readings where patient_id = p_patient and source = 'generated';
  end if;
end $$;

create or replace function set_ecg_stream(p_patient text, p_enabled boolean) returns void
language plpgsql security definer set search_path = public as $$
begin
  perform private.require_staff_of(p_patient);
  if p_enabled then
    if not exists (select 1 from profiles where id = p_patient and monitor_enabled) then
      perform private.apply_monitor(p_patient, true);
    end if;
    update profiles set ecg_stream_enabled = true, ecg_stream_started_at = now() where id = p_patient;
    perform private.audit('ecg_stream_started', p_patient, 'Live ECG waveform stream started');
  else
    update profiles set ecg_stream_enabled = false, ecg_stream_started_at = null where id = p_patient;
    perform private.audit('ecg_stream_stopped', p_patient, 'Live ECG waveform stream stopped');
  end if;
end $$;

revoke execute on function set_ecg_stream(text, boolean) from public, anon;
grant execute on function set_ecg_stream(text, boolean) to authenticated;

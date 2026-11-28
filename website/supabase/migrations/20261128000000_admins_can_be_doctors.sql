-- An administrator may also practise as a doctor: they can be assigned patients, and keep them
-- while their access stays admin or doctor.

create or replace function set_role(p_user text, p_role text) returns void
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
  if p_role not in ('doctor', 'admin') then delete from doctor_assignments where doctor_id = p_user; end if;
  update admin_requests set status = case when requested_role = p_role then 'approved' else 'rejected' end,
    reviewed_by = private.uid(), reviewed_at = now() where user_id = p_user;
  perform private.audit('role_changed', p_user, 'Access set to ' || p_role);
end $$;

create or replace function assign_doctor(p_doctor text, p_patient text, p_assigned boolean) returns void
language plpgsql security definer set search_path = public as $$
begin
  perform private.require_admin();
  if p_assigned then
    if not exists (select 1 from profiles where id = p_doctor and role in ('doctor', 'admin')) then raise exception 'not a doctor'; end if;
    insert into doctor_assignments values (p_doctor, p_patient) on conflict do nothing;
  else
    delete from doctor_assignments where doctor_id = p_doctor and patient_id = p_patient;
  end if;
  perform private.audit(case when p_assigned then 'doctor_assigned' else 'doctor_unassigned' end, p_patient,
    format('%s %s', (select name from profiles where id = p_doctor),
      case when p_assigned then 'assigned' else 'removed' end));
end $$;

-- Sampled longitudinal readings RPCs using security invoker so RLS policies on
-- ecg_readings apply automatically while avoiding PostgREST's 1000-row response cap
-- across 30d/90d patient and doctor cohort views.

create or replace function patient_sampled_readings(p_patient text, p_hours int default 2160)
returns jsonb
language sql stable security invoker set search_path = public as $$
  with scoped as (
    select id, patient_id, recorded_at, bpm, rr_intervals, is_anomaly,
           row_number() over (order by recorded_at asc) as rn,
           count(*) over () as total
    from ecg_readings
    where patient_id = p_patient
      and recorded_at >= now() - make_interval(hours => greatest(1, least(p_hours, 8760)))
  ),
  picked as (
    select id, patient_id, recorded_at, bpm, rr_intervals, is_anomaly
    from scoped
    where total <= 400
       or rn = 1
       or rn = total
       or rn % greatest(1, ceil(total / 400.0)::int) = 0
    order by recorded_at asc
  )
  select coalesce(jsonb_agg(to_jsonb(picked)), '[]'::jsonb) from picked;
$$;

create or replace function cohort_variability_readings(p_hours int default 2160)
returns jsonb
language sql stable security invoker set search_path = public as $$
  with scoped as (
    select id, patient_id, recorded_at, bpm, rr_intervals, is_anomaly,
           row_number() over (partition by patient_id order by recorded_at asc) as rn,
           count(*) over (partition by patient_id) as total
    from ecg_readings
    where recorded_at >= now() - make_interval(hours => greatest(1, least(p_hours, 8760)))
  ),
  picked as (
    select id, patient_id, recorded_at, bpm, rr_intervals, is_anomaly
    from scoped
    where total <= 90
       or rn = 1
       or rn = total
       or rn % greatest(1, ceil(total / 90.0)::int) = 0
    order by patient_id, recorded_at asc
  )
  select coalesce(jsonb_agg(to_jsonb(picked)), '[]'::jsonb) from picked;
$$;

revoke execute on function patient_sampled_readings(text, int), cohort_variability_readings(int) from public, anon;
grant execute on function patient_sampled_readings(text, int), cohort_variability_readings(int) to authenticated;

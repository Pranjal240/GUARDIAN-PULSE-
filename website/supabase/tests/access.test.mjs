// Runs the real migrations in an in-memory Postgres and checks who can do what.
// npm test
import { test, before } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, readdirSync } from 'node:fs'
import { PGlite } from '@electric-sql/pglite'

const db = new PGlite()

// The parts of Supabase the migrations rely on.
const SUPABASE_STUB = `
  create role anon nologin;
  create role authenticated nologin;
  create role service_role nologin bypassrls;
  create schema auth;
  create function auth.jwt() returns jsonb language sql stable as
    $$ select coalesce(nullif(current_setting('request.jwt.claims', true), ''), '{}')::jsonb $$;
  grant usage on schema auth, public to anon, authenticated, service_role;
  grant execute on function auth.jwt() to anon, authenticated, service_role;
  alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
  alter default privileges in schema public grant all on sequences to anon, authenticated, service_role;
  alter default privileges in schema public grant execute on functions to anon, authenticated, service_role;
`

async function as(sub, sql, params) {
  await db.exec(`set role ${sub ? 'authenticated' : 'anon'}`)
  await db.query(`select set_config('request.jwt.claims', $1, false)`, [JSON.stringify(sub ? { sub } : {})])
  try {
    return (await db.query(sql, params)).rows
  } finally {
    await db.exec('reset role')
    await db.query(`select set_config('request.jwt.claims', '', false)`)
  }
}
const root = async (sql, params) => (await db.query(sql, params)).rows
const ids = (rows, k = 'id') => rows.map((r) => r[k]).sort()

before(async () => {
  await db.exec(SUPABASE_STUB)
  const dir = new URL('../migrations/', import.meta.url)
  for (const f of readdirSync(dir).filter((f) => f.endsWith('.sql')).sort()) {
    await db.exec(readFileSync(new URL(f, dir), 'utf8'))
  }
  await db.exec(`
    insert into profiles (id, email, name, role) values
      ('super', 'pranjalmishra2409@gmail.com', 'Super', 'admin'),
      ('admin', 'admin@x.test', 'Admin', 'admin'),
      ('doc',   'doc@x.test',   'Doctor', 'doctor'),
      ('ann',   'ann@x.test',   'Ann', 'patient'),
      ('bob',   'bob@x.test',   'Bob', 'patient'),
      ('pend',  'pend@x.test',  'Pending', 'pending');
    insert into doctor_assignments (doctor_id, patient_id) values ('doc', 'ann');
    insert into chat_messages (patient_id, sender, sender_id, body) values
      ('ann', 'patient', 'ann', 'hello'), ('bob', 'patient', 'bob', 'private');
    insert into admin_requests (user_id, email, name, requested_role) values ('pend', 'pend@x.test', 'Pending', 'doctor');
  `)
})

test('each role sees only the people it should', async () => {
  assert.deepEqual(ids(await as('ann', 'select id from profiles')), ['ann'])
  assert.deepEqual(ids(await as('pend', 'select id from profiles')), ['pend'])
  assert.deepEqual(ids(await as('doc', 'select id from profiles')), ['ann', 'doc'])
  assert.equal((await as('admin', 'select id from profiles')).length, 6)
})

test('signed-out visitors get nothing', async () => {
  await assert.rejects(as(null, 'select * from profiles'), /permission denied/)
  await assert.rejects(as(null, `select create_help_request('emergency_sos')`), /permission denied/)
})

test('nobody can promote themselves or flip their own monitor', async () => {
  for (const sql of [
    `update profiles set role = 'admin' where id = 'ann'`,
    `update profiles set monitor_enabled = true where id = 'ann'`,
    `insert into profiles (id, name, role) values ('evil', 'Evil', 'admin')`,
    `insert into vitals (patient_id, bpm) values ('ann', 70)`,
    `insert into ecg_readings (patient_id, bpm) values ('ann', 70)`,
    `update admin_requests set status = 'approved'`,
  ]) await assert.rejects(as('ann', sql), /permission denied/, sql)
  await assert.rejects(as('ann', `select set_monitor('ann', true)`), /admin only/)
  await assert.rejects(as('doc', `select set_monitor('ann', true)`), /admin only/)
  await assert.rejects(as('ann', `select set_role('ann', 'admin')`), /admin only/)
})

test('a patient can edit their own contact details and no one else', async () => {
  await as('ann', `update profiles set phone = '123' where id = 'ann'`)
  await as('ann', `update profiles set phone = '999' where id = 'bob'`)
  assert.deepEqual(await root(`select id, phone from profiles where id in ('ann','bob') order by id`),
    [{ id: 'ann', phone: '123' }, { id: 'bob', phone: null }])
})

test('chat stays private and cannot be spoofed', async () => {
  assert.equal((await as('ann', 'select * from chat_messages')).length, 1)
  assert.equal((await as('doc', 'select * from chat_messages')).length, 1)
  assert.equal((await as('admin', 'select * from chat_messages')).length, 2)
  await assert.rejects(as('ann', `insert into chat_messages (patient_id, sender, sender_id, body) values ('ann','support','ann','fake')`), /row-level security/)
  await assert.rejects(as('ann', `insert into chat_messages (patient_id, sender, sender_id, body) values ('bob','patient','ann','x')`), /row-level security/)
  await assert.rejects(as('doc', `insert into chat_messages (patient_id, sender, sender_id, body) values ('bob','support','doc','x')`), /row-level security/)
  await as('doc', `insert into chat_messages (patient_id, sender, sender_id, body) values ('ann','support','doc','hi Ann')`)
  await as('doc', `delete from chat_messages where patient_id = 'ann'`)
  assert.equal((await root(`select * from chat_messages where patient_id = 'ann'`)).length, 2, 'only admins clear chats')
})

test('admin switch starts and stops the data feed', async () => {
  await root('select private.generate_readings()')
  assert.equal((await root('select * from ecg_readings')).length, 0, 'off by default')

  await as('admin', `select set_monitor('ann', true)`)
  assert.equal((await as('ann', 'select * from vitals')).length, 1, 'data appears at once')
  await root('select private.generate_readings()')
  assert.ok((await as('ann', 'select * from ecg_readings')).length >= 2)
  assert.equal((await as('bob', 'select * from vitals')).length, 0)

  await root(`insert into ecg_readings (patient_id, bpm, source) values ('ann', 80, 'device')`)
  await as('admin', `select set_monitor('ann', false)`)
  assert.equal((await root('select * from vitals')).length, 0)
  assert.deepEqual(ids(await root('select source from ecg_readings'), 'source'), ['device'], 'real readings are kept')
  await root('select private.generate_readings()')
  assert.equal((await root('select * from vitals')).length, 0, 'stays off')
})

test('real device vitals are never overwritten, even when the device goes quiet', async () => {
  await as('admin', `select set_monitor('bob', true)`)
  await root(`update vitals set bpm = 133, source = 'device', updated_at = now() - interval '2 days' where patient_id = 'bob'`)
  await root('select private.generate_readings()')
  assert.deepEqual(await root(`select bpm, source from vitals where patient_id = 'bob'`), [{ bpm: 133, source: 'device' }])
})

test('turn all off stops every patient', async () => {
  await root('delete from ecg_readings')
  await root('delete from vitals')
  await as('admin', 'select set_all_monitors(true)')
  assert.equal((await root('select * from vitals')).length, 2)
  await as('admin', 'select set_all_monitors(false)')
  assert.equal((await root(`select * from profiles where monitor_enabled`)).length, 0)
  assert.equal((await root(`select * from vitals where source = 'generated'`)).length, 0)
})

test('SOS raises one alert, flags the patient and messages the team', async () => {
  const [a] = await as('bob', `select create_help_request('emergency_sos') as id`)
  const [b] = await as('bob', `select create_help_request('emergency_sos') as id`)
  assert.equal(a.id, b.id, 'repeat taps do not pile up alerts')
  assert.equal((await root(`select * from alerts where patient_id = 'bob'`)).length, 1)
  assert.equal((await root(`select needs_support from profiles where id = 'bob'`))[0].needs_support, true)
  assert.ok((await root(`select * from chat_messages where patient_id = 'bob' and body like '%SOS%'`)).length >= 1)

  await assert.rejects(as('bob', 'select resolve_alert($1)', [a.id]), /not allowed/)
  await assert.rejects(as('doc', 'select resolve_alert($1)', [a.id]), /not allowed/)
  await as('admin', 'select resolve_alert($1)', [a.id])
  const [row] = await root('select status, resolved_by, resolved_at from alerts where id = $1', [a.id])
  assert.equal(row.status, 'resolved')
  assert.equal(row.resolved_by, 'admin')
  assert.ok(row.resolved_at)
})

test('ending support clears the flag and closes support requests', async () => {
  await as('ann', `select create_help_request('support_request')`)
  await as('doc', `select end_support('ann')`)
  assert.equal((await root(`select needs_support from profiles where id = 'ann'`))[0].needs_support, false)
  assert.equal((await root(`select * from alerts where patient_id = 'ann' and status = 'active'`)).length, 0)
})

test('doctors write notes and medication only for their patients', async () => {
  await as('doc', `insert into doctor_notes (patient_id, author_id, author_name, note) values ('ann','doc','Doctor','stable')`)
  await assert.rejects(as('doc', `insert into doctor_notes (patient_id, author_id, author_name, note) values ('bob','doc','Doctor','x')`), /row-level security/)
  await as('doc', `insert into medications (patient_id, name, created_by) values ('ann','Aspirin','doc')`)
  await assert.rejects(as('ann', `insert into medications (patient_id, name, created_by) values ('ann','Candy','ann')`), /row-level security/)
  await as('ann', `update medications set last_taken_on = current_date`)
  assert.ok((await root('select last_taken_on from medications'))[0].last_taken_on)
  await assert.rejects(as('ann', `update medications set name = 'Candy'`), /permission denied/)
  assert.equal((await as('ann', 'select * from doctor_notes')).length, 0, 'clinical notes are staff only')
})

test('monitoring mode and heart limits are saved by staff only, within safe ranges', async () => {
  await as('doc', `select update_patient_settings('ann', 'sleep', 45, 140)`)
  assert.deepEqual(await root(`select mode, bpm_low, bpm_high from profiles where id = 'ann'`), [{ mode: 'sleep', bpm_low: 45, bpm_high: 140 }])
  await assert.rejects(as('ann', `select update_patient_settings('ann', 'normal', 50, 130)`), /not allowed/)
  await assert.rejects(as('doc', `select update_patient_settings('bob', 'normal', 50, 130)`), /not allowed/)
  await assert.rejects(as('admin', `select update_patient_settings('ann', 'normal', 5, 400)`), /check constraint/)
})

test('only admins grant access, and protected accounts cannot be demoted', async () => {
  await assert.rejects(as('doc', `select review_request('pend', true)`), /admin only/)
  await as('admin', `select review_request('pend', true)`)
  assert.equal((await root(`select role from profiles where id = 'pend'`))[0].role, 'doctor')
  assert.equal((await as('pend', 'select id from profiles')).length, 1, 'new doctor has no patients yet')
  await as('admin', `select assign_doctor('pend', 'bob', true)`)
  assert.equal((await as('pend', 'select id from profiles')).length, 2)
  await as('admin', `select set_role('pend', 'patient')`)
  assert.equal((await as('pend', 'select id from profiles')).length, 1, 'old assignments grant nothing')
  await assert.rejects(as('admin', `select set_role('super', 'patient')`), /protected/)
  await assert.rejects(as('admin', `select set_role('admin', 'patient')`), /own access/)
})

test('every privileged action is recorded and only admins read the record', async () => {
  const actions = ids(await as('admin', 'select distinct action from audit_log'), 'action')
  for (const a of ['monitor_enabled', 'monitor_disabled', 'alert_resolved', 'admin_request_approved', 'role_changed', 'doctor_assigned'])
    assert.ok(actions.includes(a), a)
  assert.equal((await as('doc', 'select * from audit_log')).length, 0)
})

test('camera signalling is limited to the patient and their staff', async () => {
  await as('ann', `insert into camera_signals (patient_id, session_id, sender, kind, payload) values ('ann','s1','patient','offer','{}')`)
  await as('doc', `insert into camera_signals (patient_id, session_id, sender, kind, payload) values ('ann','s1','viewer','answer','{}')`)
  assert.equal((await as('bob', `select * from camera_signals where patient_id = 'ann'`)).length, 0)
  await assert.rejects(as('bob', `insert into camera_signals (patient_id, session_id, sender, kind, payload) values ('ann','s1','viewer','answer','{}')`), /row-level security/)
})

test('the owner has every admin and doctor permission', async () => {
  assert.equal((await as('super', 'select id from profiles')).length, 6)
  await as('super', `select set_monitor('bob', true)`)
  await as('super', `select update_patient_settings('bob', 'normal', 48, 135)`)
  await as('super', `insert into doctor_notes (patient_id, author_id, author_name, note) values ('bob','super','Super','seen')`)
  await as('super', `insert into medications (patient_id, name, created_by) values ('bob','Aspirin','super')`)
  await as('super', `insert into chat_messages (patient_id, sender, sender_id, body) values ('bob','support','super','hello')`)
  await as('super', `select end_support('bob')`)
})

test('an admin can also be a patient’s doctor, and keeps those patients while an admin', async () => {
  const mine = async () => (await root(`select patient_id from doctor_assignments where doctor_id = 'admin'`)).length
  await as('super', `select assign_doctor('admin', 'bob', true)`)
  assert.equal(await mine(), 1)
  await as('super', `select set_role('admin', 'admin')`)
  assert.equal(await mine(), 1)
  await as('super', `select set_role('admin', 'patient')`)
  assert.equal(await mine(), 0)
  await assert.rejects(as('super', `select assign_doctor('ann', 'bob', true)`), /not a doctor/)
  await root(`update profiles set role = 'admin' where id = 'admin'`)
})

// ─── care links, emergency contacts, devices and who gets told ───
const one = async (who, sql, params) => (await as(who, sql, params))[0]
const asServer = async (sql, params) => {
  await db.exec('set role service_role')
  try { return (await db.query(sql, params)).rows } finally { await db.exec('reset role') }
}

test('a patient chooses a doctor by email, and only that gives the doctor access', async () => {
  await root(`delete from doctor_assignments`)
  assert.deepEqual(ids(await as('doc', 'select id from profiles')), ['doc'])
  await assert.rejects(as('bob', `select choose_doctor('ann@x.test')`), /no doctor account/)
  await assert.rejects(as('bob', `select choose_doctor('nobody@x.test')`), /no doctor account/)
  assert.equal((await one('bob', `select choose_doctor('  DOC@x.test ') as name`)).name, 'Doctor')
  assert.deepEqual(ids(await as('doc', 'select id from profiles')), ['bob', 'doc'])
  assert.deepEqual(ids(await as('bob', 'select * from my_care_team()'), 'doctor_id'), ['doc'])
  assert.equal((await as('ann', 'select * from my_care_team()')).length, 0)
  await as('ann', `select remove_doctor('doc')`)
  assert.equal((await as('bob', 'select * from my_care_team()')).length, 1, 'only your own link can be removed')
  await as('bob', `select remove_doctor('doc')`)
  assert.deepEqual(ids(await as('doc', 'select id from profiles')), ['doc'])
  await assert.rejects(as('bob', `insert into doctor_assignments (doctor_id, patient_id) values ('doc','ann')`), /permission denied/)
})

test('a doctor invitation does nothing until the invited patient accepts', async () => {
  await assert.rejects(as('ann', `select invite_patient('bob@x.test')`), /doctors only/)
  const { id } = await one('doc', `select invite_patient('Ann@x.test') as id`)
  assert.equal(Number((await one('doc', `select invite_patient('ann@x.test') as id`)).id), Number(id), 'no duplicate invitations')
  assert.deepEqual(ids(await as('doc', 'select id from profiles')), ['doc'])
  assert.equal((await as('bob', 'select * from my_invites()')).length, 0)
  assert.equal((await as('bob', 'select * from care_invites')).length, 0)
  assert.equal((await one('ann', 'select * from my_invites()')).doctor_name, 'Doctor')
  await assert.rejects(as('bob', 'select answer_invite($1, true)', [id]), /not allowed/)
  await assert.rejects(as('doc', 'select answer_invite($1, true)', [id]), /not allowed/)
  await assert.rejects(as('doc', `update care_invites set status = 'accepted'`), /permission denied/)
  await as('ann', 'select answer_invite($1, true)', [id])
  assert.deepEqual(ids(await as('doc', 'select id from profiles')), ['ann', 'doc'])
  await assert.rejects(as('doc', `select invite_patient('ann@x.test')`), /already your patient/)
})

test('emergency contacts belong to the patient, are limited, and are open to admins', async () => {
  const add = (who, patient, phone) => as(who, `insert into emergency_contacts (patient_id, name, relation, phone) values ($1, 'Maa', 'Mother', $2)`, [patient, phone])
  await add('ann', 'ann', '+91 98765 43210')
  await assert.rejects(add('ann', 'ann', 'call me'), /check constraint/)
  await assert.rejects(add('ann', 'bob', '+919876543210'), /row-level security/)
  await assert.rejects(add('doc', 'ann', '+919876543210'), /row-level security/)
  await add('admin', 'ann', '+919876500000')
  assert.equal((await as('doc', 'select * from emergency_contacts')).length, 2, 'the patient’s doctor can read them')
  assert.equal((await as('bob', 'select * from emergency_contacts')).length, 0)
  for (let i = 0; i < 3; i++) await add('ann', 'ann', `+9198765000${i}1`)
  await assert.rejects(add('ann', 'ann', '+919876599999'), /at most 5/)
  await root(`delete from emergency_contacts where id not in (select min(id) from emergency_contacts)`)
})

test('an emergency tells the doctor and admins and queues calls to the contacts', async () => {
  await root('delete from alerts')
  await root(`update profiles set phone = '+919000000001' where id = 'doc'`)
  const { id } = await one('ann', `select create_help_request('emergency_sos') as id`)
  const rows = await root('select channel, audience, name, phone, status from notifications where alert_id = $1', [id])
  const pick = (c, a) => rows.filter((r) => r.channel === c && r.audience === a)
  assert.equal(pick('app', 'doctor').length, 1)
  assert.equal(pick('app', 'admin').length, (await root(`select * from profiles where role = 'admin'`)).length)
  assert.deepEqual(pick('call', 'contact').map((r) => [r.phone, r.status]), [['+91 98765 43210', 'queued']])
  assert.equal(pick('sms', 'contact').length, 1)
  assert.equal(pick('sms', 'doctor').length, 1)
  assert.equal((await as('ann', 'select * from notifications')).length, rows.length)
  assert.equal((await as('bob', 'select * from notifications')).length, 0)
  await assert.rejects(as('ann', `update notifications set status = 'sent'`), /permission denied/)
  await assert.rejects(as('bob', 'select cancel_my_alert($1)', [id]), /not allowed/)
  await as('ann', 'select cancel_my_alert($1)', [id])
  assert.equal((await root('select status from alerts where id = $1', [id]))[0].status, 'resolved')
  await as('ann', `select create_help_request('support_request')`)
  assert.equal((await root(`select * from notifications n join alerts a on a.id = n.alert_id where a.type = 'support_request'`)).length, 0, 'support requests call nobody')
})

test('a medical kit sends readings with its own key, which only the server can use', async () => {
  await root('delete from alerts'); await root('delete from vitals'); await root('delete from ecg_readings')
  await assert.rejects(as('bob', `select create_device('ann', 'Kit')`), /not allowed/)
  const { key } = await one('ann', `select create_device('ann', 'Wrist kit') as key`)
  assert.match(key, /^gp_[0-9a-f]{64}$/)
  await assert.rejects(as('ann', 'select key_hash from devices'), /permission denied/)
  assert.equal((await as('ann', 'select id, name from devices')).length, 1)
  assert.equal((await as('bob', 'select id from devices')).length, 0)
  const send = async (k, body) => (await asServer('select device_ingest($1, $2) as r', [k, JSON.stringify(body)]))[0].r
  await assert.rejects(as('ann', 'select device_ingest($1, $2)', [key, '{"bpm":70}']), /permission denied/)
  await assert.rejects(send('gp_wrong', { bpm: 70 }), /unknown device key/)

  await as('admin', `select set_monitor('ann', false)`)
  assert.equal((await send(key, { bpm: 70 })).monitoring, false)
  assert.equal((await root(`select * from vitals where patient_id = 'ann'`)).length, 0, 'nothing is stored while switched off')

  await as('admin', `select set_monitor('ann', true)`)
  await send(key, { bpm: 72, spo2: 97.6, location: { lat: 28.6, lng: 77.2 } })
  assert.deepEqual(await root(`select bpm, spo2, source from vitals where patient_id = 'ann'`), [{ bpm: 72, spo2: 98, source: 'device' }])
  assert.deepEqual(await root(`select distinct source from ecg_readings where patient_id = 'ann'`), [{ source: 'device' }])
  assert.equal((await root(`select last_location->>'lat' as lat from profiles where id = 'ann'`))[0].lat, '28.6')
  await assert.rejects(send(key, { bpm: 900 }), /out of range/)

  const high = await send(key, { bpm: 171 })
  assert.equal(high.new_alert, true)
  assert.equal((await send(key, { bpm: 175 })).new_alert, false, 'one alert, not one per reading')
  assert.deepEqual(await root(`select type from alerts where patient_id = 'ann'`), [{ type: 'cardiac' }])
  assert.ok((await root(`select * from notifications where alert_id = $1 and channel = 'call'`, [high.alert])).length >= 1)

  await as('admin', `select set_monitor('ann', false)`)
  assert.equal((await send(key, { alarm: 'sos' })).new_alert, true, 'an SOS button works even when monitoring is off')
  const [d] = await root('select id from devices')
  await as('ann', 'select revoke_device($1)', [d.id])
  await assert.rejects(send(key, { alarm: 'sos' }), /unknown device key/)
})

test('admins can correct a person’s details; others cannot', async () => {
  await assert.rejects(as('doc', `select admin_update_profile('ann', 'X', null)`), /admin only/)
  await as('admin', `select admin_update_profile('ann', 'Ann Rao', '+919111111111')`)
  assert.deepEqual(await root(`select name, phone from profiles where id = 'ann'`), [{ name: 'Ann Rao', phone: '+919111111111' }])
  await assert.rejects(as('admin', `select admin_update_profile('ann', '', null)`), /name/)
})

test('signed-out visitors cannot reach any of the new tables or functions', async () => {
  for (const sql of ['select * from care_invites', 'select * from emergency_contacts', 'select id from devices', 'select * from notifications',
    `select choose_doctor('doc@x.test')`, `select device_ingest('x', '{}')`, `select create_device('ann', 'x')`])
    await assert.rejects(as(null, sql), /permission denied/, sql)
})

test('sample activity fills the panels without touching real people or calling anyone', async () => {
  const real = async () => (await root(`select (select count(*) from alerts where patient_id not like 'sample%')::int as alerts, (select count(*) from profiles where id not like 'sample%')::int as people`))[0]
  const before = await real()
  await root('delete from notifications')
  const sql = readFileSync(new URL('../sample-activity.sql', import.meta.url), 'utf8')
  await db.exec(sql)
  await db.exec(sql)
  assert.equal((await root(`select * from profiles where id like 'sample%'`)).length, 6)
  assert.equal((await root(`select * from alerts where patient_id like 'sample%'`)).length, 76)
  await root('select private.sample_tick()')
  assert.equal((await root('select * from notifications')).length, 0, 'nobody is ever called about sample alarms')
  assert.deepEqual(await real(), before)
})

test('longitudinal sampled readings RPCs enforce RLS for doctors, patients, and admins', async () => {
  await root(`delete from ecg_readings where patient_id in ('ann', 'bob')`)
  await root(`insert into doctor_assignments (doctor_id, patient_id) values ('doc', 'ann') on conflict do nothing`)
  await root(`insert into ecg_readings (patient_id, bpm, source) values ('ann', 74, 'device'), ('bob', 81, 'device')`)
  const docCohort = (await one('doc', `select cohort_variability_readings(2160) as rows`)).rows
  assert.deepEqual(docCohort.map((r) => r.patient_id), ['ann'])
  const annSelf = (await one('ann', `select patient_sampled_readings('ann', 2160) as rows`)).rows
  assert.equal(annSelf.length, 1)
  const annBob = (await one('ann', `select patient_sampled_readings('bob', 2160) as rows`)).rows
  assert.equal(annBob.length, 0)
  const adminCohort = (await one('admin', `select cohort_variability_readings(2160) as rows`)).rows
  assert.ok(adminCohort.some((r) => r.patient_id === 'ann') && adminCohort.some((r) => r.patient_id === 'bob'))
  await assert.rejects(as(null, `select cohort_variability_readings(2160)`), /permission denied/)
})

test('staff can trigger and stop manual ECG stream for assigned patients; patients cannot', async () => {
  await root(`insert into doctor_assignments (doctor_id, patient_id) values ('doc', 'ann') on conflict do nothing`)
  await assert.rejects(as('ann', `select set_ecg_stream('ann', true)`), /not allowed/)
  await assert.rejects(as('doc', `select set_ecg_stream('bob', true)`), /not allowed/)

  await as('doc', `select set_ecg_stream('ann', true)`)
  assert.deepEqual(
    await root(`select ecg_stream_enabled, monitor_enabled from profiles where id = 'ann'`),
    [{ ecg_stream_enabled: true, monitor_enabled: true }],
  )

  await as('admin', `select set_ecg_stream('ann', false)`)
  assert.equal((await one('ann', `select ecg_stream_enabled from profiles where id = 'ann'`)).ecg_stream_enabled, false)

  await as('admin', `select set_ecg_stream('ann', true)`)
  await as('admin', `select set_monitor('ann', false)`)
  assert.deepEqual(
    await root(`select ecg_stream_enabled, monitor_enabled from profiles where id = 'ann'`),
    [{ ecg_stream_enabled: false, monitor_enabled: false }],
  )
})

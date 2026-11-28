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

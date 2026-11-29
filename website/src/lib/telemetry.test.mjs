// Drives the real engine against a stand-in database to check who gets generated data, and when.
import { test, after } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import ts from 'typescript'

// the engine imports its neighbours without file extensions, so it is compiled into a scratch folder first
const out = mkdtempSync(join(tmpdir(), 'gp-telemetry-'))
after(() => rmSync(out, { recursive: true, force: true }))
for (const name of ['telemetry', 'telemetry-model', 'ecg-live', 'vitals']) {
  const js = ts.transpileModule(readFileSync(new URL(`./${name}.ts`, import.meta.url), 'utf8'), { compilerOptions: { module: 99, target: 99 } }).outputText
  writeFileSync(join(out, `${name}.mjs`), js.replace(/from (["'])\.\/([\w-]+)\1/g, 'from "./$2.mjs"'))
}
writeFileSync(join(out, 'session.mjs'), 'export const dbReady = false; export const adminDb = () => null')
const load = () => import(`${pathToFileURL(join(out, 'telemetry.mjs')).href}`)

const ago = (ms) => new Date(Date.now() - ms).toISOString()
const patient = (id, extra) => ({ id, name: id, role: 'patient', mode: 'normal', monitor_enabled: true, monitor_enabled_at: ago(60_000), last_active: ago(0), bpm_low: 50, bpm_high: 130, ...extra })
const row = (id, extra) => ({ patient_id: id, bpm: 70, spo2: 98, hrv: 42, source: 'generated', updated_at: ago(40_000), ...extra })

/** Records every write; answers reads from the rows given. */
function fakeDb(profiles, vitals, alerts = [], audit = []) {
  const writes = []
  return { writes, from(table) {
    const calls = []
    const query = new Proxy({}, { get(_, key) {
      if (key !== 'then') return (...args) => { calls.push([key, ...args]); return query }
      return (done) => {
        const find = (m) => calls.find((c) => c[0] === m)
        const write = find('insert') ?? find('upsert') ?? find('update') ?? find('delete')
        const who = calls.find((c) => c[0] === 'eq' && ['id', 'patient_id'].includes(c[1]))?.[2]
        let data = [], count = 0
        if (write) writes.push({ table, op: write[0], value: write[1], who, calls })
        else if (table === 'profiles') data = find('maybeSingle') ? profiles.find((p) => p.id === who) ?? null : find('in') ? [] : profiles
        else if (table === 'alerts') data = alerts
        else if (table === 'audit_log') data = audit
        else if (table === 'vitals') data = find('maybeSingle') ? vitals.find((v) => v.patient_id === who) ?? null : vitals
        else { data = find('limit') ? [] : find('maybeSingle') ? null : []; count = 0 }
        return done({ data, count, error: null })
      }
    } })
    return query
  } }
}

const valuesFor = (db, table, id) => db.writes.filter((w) => w.table === table).flatMap((w) => [w.value].flat().map((v) => ({ op: w.op, who: v?.patient_id ?? w.who, ...v }))).filter((v) => v.who === id)

test('signing in loads no monitoring data until a monitor or staff switch it on', async () => {
  const { provisionUserTelemetry } = await load()
  const db = fakeDb([patient('new', { monitor_enabled: false, monitor_enabled_at: null })], [])
  await provisionUserTelemetry(db, 'new', 'patient')
  assert.deepEqual(db.writes.map((w) => w.table).filter((t) => t !== 'doctor_assignments'), [])
})

test('an ECG monitor keeps the heart figures; the engine fills in the rest', async () => {
  const { tickTelemetry } = await load()
  const db = fakeDb([patient('ecg', { monitor_enabled_at: null }), patient('plain')], [row('ecg', { source: 'device', bpm: 117, hrv: null, updated_at: ago(2000) }), row('plain')])
  const real = Date.now
  await tickTelemetry(db)
  Date.now = () => real() + 12_000 // everyone is due, the monitor is still fresh
  await tickTelemetry(db)
  Date.now = real
  const vitals = valuesFor(db, 'vitals', 'ecg').filter((v) => v.op === 'update')
  assert.ok(vitals.length && vitals.at(-1).spo2 > 80 && vitals.at(-1).bp_sys > 80, 'other vitals are generated')
  for (const v of vitals) for (const key of ['bpm', 'hrv', 'heart_rhythm', 'updated_at', 'source']) assert.ok(!(key in v), `${key} belongs to the monitor`)
  assert.equal(valuesFor(db, 'ecg_readings', 'ecg').length, 0, 'no generated heart history beside a real monitor')
  assert.ok(valuesFor(db, 'vitals', 'plain').some((v) => v.op === 'upsert' && v.source === 'generated'))
})

test('a silent or disconnected ECG monitor auto-stops every data feed until restarted', async () => {
  const { tickTelemetry } = await load()
  const gone = { source: 'device', updated_at: ago(60_000) }
  const db = fakeDb([patient('auto', { monitor_enabled_at: null }), patient('staff', { ecg_stream_enabled: true })], [row('auto', gone), row('staff', gone)])
  await tickTelemetry(db)
  for (const id of ['auto', 'staff']) {
    assert.ok(valuesFor(db, 'profiles', id).some((v) => v.monitor_enabled === false && v.ecg_stream_enabled === false))
    assert.ok(db.writes.some((w) => w.table === 'vitals' && w.op === 'delete' && w.who === id))
    assert.ok(valuesFor(db, 'audit_log', id).length === 0 || db.writes.some((w) => w.table === 'audit_log' && w.value?.action === 'ecg_disconnected'))
  }
})

test('fluctuating ECG history rows are written only when clinician ECG stream is triggered', async () => {
  const { tickTelemetry } = await load()
  const standby = patient('standby', { ecg_stream_enabled: false })
  const triggered = patient('triggered', { ecg_stream_enabled: true })
  const db = fakeDb([standby, triggered], [row('standby'), row('triggered')])
  const real = Date.now
  await tickTelemetry(db)
  db.writes.length = 0
  Date.now = () => real() + 35_000
  await tickTelemetry(db)
  Date.now = real
  assert.equal(valuesFor(db, 'ecg_readings', 'standby').length, 0, 'standby patient gets no automated ECG strip rows')
  assert.ok(valuesFor(db, 'ecg_readings', 'triggered').length >= 1, 'triggered patient gets fluctuating ECG history rows')
})

test('the engine never raises, closes or invents an alert or a message', async () => {
  const { provisionUserTelemetry, tickTelemetry } = await load()
  const old = { id: 'a1', patient_id: 'watched', type: 'support_request', status: 'active', created_at: ago(3_600_000), timeline: [] }
  for (const open of [[], [old]]) {
    const db = fakeDb([patient('watched')], [row('watched')], open)
    await provisionUserTelemetry(db, 'watched', 'patient')
    const real = Date.now
    for (const later of [200_000, 400_000, 600_000]) { Date.now = () => real() + later; await tickTelemetry(db) }
    Date.now = real
    assert.deepEqual(db.writes.filter((w) => ['alerts', 'chat_messages'].includes(w.table)).map((w) => w.table + ' ' + w.op), [])
  }
})

test('opening your own panel starts the monitor, unless the care team switched it off', async () => {
  const { provisionUserTelemetry } = await load()
  const off = { monitor_enabled: false, monitor_enabled_at: null }
  const open = fakeDb([patient('fresh', off)], [])
  await provisionUserTelemetry(open, 'fresh', 'patient', { forceEnable: true })
  assert.ok(valuesFor(open, 'profiles', 'fresh').some((v) => v.monitor_enabled === true))
  assert.ok(valuesFor(open, 'vitals', 'fresh').some((v) => v.source === 'generated'))
  const stopped = fakeDb([patient('stopped', off)], [], [], [{ action: 'monitor_disabled' }])
  await provisionUserTelemetry(stopped, 'stopped', 'patient', { forceEnable: true })
  assert.equal(valuesFor(stopped, 'profiles', 'stopped').length + valuesFor(stopped, 'vitals', 'stopped').length, 0)
})

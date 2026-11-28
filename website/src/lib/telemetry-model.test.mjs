import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  buildClinicalNote,
  buildHistoricalAlerts,
  buildMedications,
  buildStarterChat,
  generateHistory,
  initialMetricSchedule,
  initialVitals,
  mulberry32,
  personaFor,
  pickNextIntervalMs,
  stepVitals,
} from './telemetry-model.ts'

const FORBIDDEN = /\b(simulat\w*|sample|mock\w*|fake|dummy|generated)\b/i

test('every patient receives distinct physiological baselines and starting vitals', () => {
  const now = Date.parse('2026-11-28T07:30:00Z')
  const a = initialVitals('user_alpha_01', 'normal', now, mulberry32(101))
  const b = initialVitals('user_beta_02', 'normal', now, mulberry32(202))
  assert.notDeepEqual(a.vitals, b.vitals)
  assert.ok(a.vitals.bpm >= 48 && a.vitals.bpm <= 122)
  assert.ok(a.vitals.spo2 >= 93 && a.vitals.spo2 <= 100)
  assert.ok(Number.isInteger(a.vitals.bpm))
  assert.ok(Number.isInteger(a.vitals.bp_sys))
  assert.ok(Number.isInteger(a.vitals.bp_dia))
})

test('update intervals vary naturally across 3-4s, 5-7s, 7-8s, and 9-10s bands', () => {
  const rand = mulberry32(42)
  const samples = Array.from({ length: 120 }, () => pickNextIntervalMs('resting', rand))
  assert.ok(samples.every((ms) => ms >= 3000 && ms <= 10500), 'stays within 3s..10.5s')
  assert.ok(samples.some((ms) => ms < 4500), 'includes 3-4s updates')
  assert.ok(samples.some((ms) => ms >= 4500 && ms < 7000), 'includes 5-7s updates')
  assert.ok(samples.some((ms) => ms >= 7000 && ms < 8600), 'includes 7-8s updates')
  assert.ok(samples.some((ms) => ms >= 8600), 'includes 9-10s updates')
  const unique = new Set(samples)
  assert.ok(unique.size > 40, 'intervals are variable rather than fixed')
})

test('vitals evolve smoothly over steps and respect patient mode', () => {
  const now = Date.parse('2026-11-28T07:30:00Z')
  const rand = mulberry32(77)
  let current = initialVitals('patient_parkinson', 'parkinson', now, rand).vitals
  for (let i = 0; i < 12; i++) {
    const next = stepVitals(current, 'patient_parkinson', 'parkinson', 'light_activity', rand)
    assert.ok(Math.abs(next.bpm - current.bpm) <= 3, 'bpm changes smoothly between readings')
    current = next
  }
  const parkinsonPersona = personaFor('patient_parkinson', 'parkinson')
  const normalPersona = personaFor('patient_parkinson', 'normal')
  assert.ok(parkinsonPersona.baseTremor > normalPersona.baseTremor)
  assert.ok(parkinsonPersona.baseGait < normalPersona.baseGait)
})

test('independent physiological schedules keep slow vitals steady while bpm steps', () => {
  const t0 = Date.parse('2026-11-28T08:00:00Z')
  const rand = mulberry32(314)
  const base = initialVitals('patient_calm_01', 'normal', t0, rand).vitals
  const schedule = initialMetricSchedule(t0, rand)
  // Force only bpm to be due right away while temperature and SpO2 remain scheduled later
  schedule.bpm = t0 + 100
  const after5s = stepVitals(base, 'patient_calm_01', 'normal', 'resting', rand, schedule, t0 + 5000)
  assert.equal(after5s.body_temp, base.body_temp, 'body temperature does not jitter every 5s')
  assert.equal(after5s.spo2, base.spo2, 'blood oxygen remains steady on short heartbeat ticks')
  assert.ok(Math.abs(after5s.bpm - base.bpm) <= 2, 'bpm steps smoothly by at most 2')
})

test('history covers 1h, 24h, 7d, 30d, and 90d windows smoothly', () => {
  const now = Date.parse('2026-11-28T07:30:00Z')
  const rows = generateHistory('user_hist_01', 'normal', now, 76)
  assert.ok(rows.length >= 450)
  const oldest = Date.parse(rows[0].recorded_at)
  const newest = Date.parse(rows[rows.length - 1].recorded_at)
  assert.ok(now - oldest >= 89 * 86_400_000, 'reaches back 90 days')
  assert.ok(now - newest <= 60_000, 'reaches up to present minute')
  const lastHour = rows.filter((r) => now - Date.parse(r.recorded_at) <= 3_600_000)
  assert.ok(lastHour.length >= 20, 'dense enough for 1 hour trend graph')
})

test('generated clinical data never mentions simulated, sample, mock, or fake wording', () => {
  const now = Date.parse('2026-11-28T07:30:00Z')
  const meds = buildMedications('user_clean_01', 'parkinson')
  const note = buildClinicalNote('user_clean_01', 'normal')
  const alerts = buildHistoricalAlerts('user_clean_01', now, true)
  const chats = buildStarterChat('user_clean_01', now)
  const textBlob = JSON.stringify({ meds, note, alerts, chats })
  assert.doesNotMatch(textBlob, FORBIDDEN)
  assert.ok(alerts.every((a) => !['emergency_sos', 'cardiac', 'seizure'].includes(a.type) || a.status === 'resolved'))
})

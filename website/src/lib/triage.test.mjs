import test from 'node:test'
import assert from 'node:assert/strict'
import { assess, forecast, suggestReplies, urgentWords } from './triage.ts'

const healthy = { bpm: 72, spo2: 98, hrv: 45, stress: 25, body_temp: 98.4, resp_rate: 15, bp_sys: 120, bp_dia: 78, tremor_score: 4, seizure_risk: 3, panic_score: 8 }
const v = (over) => ({ ...healthy, ...over })
const limits = { low: 50, high: 130 }

test('normal readings are stable and score nothing', () => {
  const t = assess({ vitals: healthy, ...limits })
  assert.deepEqual([t.level, t.score, t.news], ['stable', 0, 0])
  assert.deepEqual(t.reasons, [])
})

test('vital signs follow the NEWS2 bands', () => {
  // one reading in the worst band is enough to raise someone
  const low = assess({ vitals: v({ spo2: 90 }), ...limits })
  assert.deepEqual([low.level, low.news], ['high', 3])
  assert.match(low.reasons[0], /Oxygen 90%/)
  const bad = assess({ vitals: v({ spo2: 92, resp_rate: 26, bp_sys: 95, body_temp: 102.6 }), ...limits })
  assert.equal(bad.news, 2 + 3 + 2 + 2)
  assert.equal(bad.level, 'critical')
  assert.equal(assess({ vitals: v({ resp_rate: 22 }), ...limits }).level, 'watch')
})

test("the patient's own heart limits matter", () => {
  const t = assess({ vitals: v({ bpm: 108 }), low: 50, high: 100 })
  assert.equal(t.level, 'high')
  assert.match(t.reasons.join(' '), /above their limit of 100/)
})

test('an open SOS comes first whatever the readings say', () => {
  const t = assess({ vitals: healthy, ...limits, alerts: [{ type: 'emergency_sos', status: 'active' }] })
  assert.deepEqual([t.level, t.score], ['critical', 100])
  assert.equal(assess({ vitals: healthy, ...limits, alerts: [{ type: 'emergency_sos', status: 'resolved' }] }).level, 'stable')
})

test('without readings the level is unknown, but a request still shows', () => {
  assert.equal(assess({ vitals: null }).level, 'unknown')
  assert.equal(assess({ vitals: null, needsSupport: true }).level, 'watch')
  assert.equal(assess({ vitals: null, lastMessage: 'I have chest pain' }).level, 'high')
})

test('urgent words are caught, plain denials are not', () => {
  for (const s of ['I have chest pain', "I can't breathe properly", 'she fainted', 'feeling suicidal', 'saans nahi aa rahi']) assert.ok(urgentWords(s), s)
  for (const s of ['no chest pain today', 'I do not have chest pain', 'feeling fine', 'my chest of drawers']) assert.equal(urgentWords(s), null, s)
})

const series = (start, perMin, minutes = 10, now = Date.parse('2026-11-28T09:00:00Z'), noise = 0) =>
  Array.from({ length: minutes * 2 + 1 }, (_, i) => ({ recorded_at: new Date(now - (minutes * 60 - i * 30) * 1000).toISOString(), bpm: Math.round(start + (perMin * i) / 2 + (i % 2 ? noise : -noise)) }))
const now = Date.parse('2026-11-28T09:00:00Z')

test('a steady climb is projected to the limit', () => {
  const f = forecast(series(90, 2), 50, 130, now)
  assert.equal(f.trend, 'rising')
  assert.ok(f.minutesToLimit >= 9 && f.minutesToLimit <= 11, String(f.minutesToLimit))
  assert.match(f.text, /130/)
})

test('a rate outside a limit but coming back is not projected to the other one', () => {
  const f = forecast(series(160, -2), 50, 130, now)
  assert.deepEqual([f.trend, f.minutesToLimit], ['falling', 0])
  assert.match(f.text, /still above the limit of 130/)
})

test('flat, noisy or old readings promise nothing', () => {
  assert.equal(forecast(series(72, 0), 50, 130, now).trend, 'steady')
  assert.equal(forecast(series(80, 0.8, 10, now, 14), 50, 130, now).minutesToLimit, null)
  assert.equal(forecast(series(90, 2), 50, 130, now + 3600_000), null)
  assert.equal(forecast(series(90, 2).slice(0, 3), 50, 130, now), null)
})

test('suggested replies put safety first for an urgent case', () => {
  assert.match(suggestReplies('staff', { level: 'critical', lastMessage: 'chest pain' })[0], /112/)
  assert.ok(suggestReplies('staff', { level: 'stable' }).length >= 3)
  assert.ok(suggestReplies('patient', { level: 'stable' }).every((s) => s.length < 80))
})

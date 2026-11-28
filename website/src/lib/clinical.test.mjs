import { test } from 'node:test'
import assert from 'node:assert/strict'
import { analyzePatientVariability, computeHrvMetrics, computeWeeklyTrend } from './clinical.ts'

test('HRV metrics compute RMSSD, SDNN, and pNN50 from RR intervals', () => {
  const readings = [
    { bpm: 72, rr_intervals: [820, 860, 810, 880, 830] },
    { bpm: 74, rr_intervals: [805, 845, 790, 855, 815] },
  ]
  const hrv = computeHrvMetrics(readings)
  assert.ok(hrv.rmssdMs !== null && hrv.rmssdMs > 30 && hrv.rmssdMs < 90)
  assert.ok(hrv.sdnnMs !== null && hrv.sdnnMs > 15)
  assert.ok(hrv.pnn50Pct !== null && hrv.pnn50Pct >= 0 && hrv.pnn50Pct <= 100)
})

test('longitudinal trend slope reflects upward drift across multi-week readings', () => {
  const start = Date.parse('2026-10-28T08:00:00Z')
  const rows = Array.from({ length: 15 }, (_, i) => ({
    recorded_at: new Date(start + i * 2 * 86_400_000).toISOString(),
    bpm: 66 + i,
  }))
  const slope = computeWeeklyTrend(rows)
  assert.ok(slope !== null && slope > 3 && slope < 4, `expected ~3.5 bpm/wk, got ${slope}`)
})

test('variability analysis computes circadian dip, range, and clinical findings', () => {
  const now = Date.parse('2026-11-28T12:00:00Z')
  const readings = []
  for (let d = 0; d < 14; d++) {
    const dayBase = now - d * 86_400_000
    // Daytime reading (14:00 local-ish) and night reading (03:00)
    const dayDate = new Date(dayBase)
    dayDate.setHours(14, 0, 0, 0)
    const nightDate = new Date(dayBase)
    nightDate.setHours(3, 0, 0, 0)
    readings.push({
      id: d * 2 + 1,
      recorded_at: dayDate.toISOString(),
      bpm: 82,
      rr_intervals: [730, 755, 725, 760, 735],
      is_anomaly: false,
    })
    readings.push({
      id: d * 2 + 2,
      recorded_at: nightDate.toISOString(),
      bpm: 64,
      rr_intervals: [935, 980, 920, 990, 940],
      is_anomaly: false,
    })
  }

  const out = analyzePatientVariability({ bpm_low: 50, bpm_high: 130, mode: 'normal' }, readings, null, [], now)
  assert.equal(out.minBpm, 64)
  assert.equal(out.maxBpm, 82)
  assert.equal(out.dayMeanBpm, 82)
  assert.equal(out.nightMeanBpm, 64)
  assert.ok(out.nocturnalDipPct !== null && out.nocturnalDipPct > 20)
  assert.equal(out.riskLevel, 'Stable')
  assert.ok(out.findings.length >= 2)
})

// Pure clinical variability, autonomic balance, and longitudinal trend calculations
// computed from stored readings, vitals, and alerts.

import type { Alert, Patient, Reading, Vitals } from './data'

export interface ClinicalAnalysis {
  sampleCount: number
  meanBpm: number | null
  minBpm: number | null
  maxBpm: number | null
  bpmStdDev: number | null
  rmssdMs: number | null
  sdnnMs: number | null
  pnn50Pct: number | null
  dayMeanBpm: number | null
  nightMeanBpm: number | null
  nocturnalDipPct: number | null
  trendBpmPerWeek: number | null
  anomalyRatePct: number | null
  stabilityScore: number
  riskLevel: 'Stable' | 'Monitor' | 'Elevated risk'
  findings: string[]
}

const round1 = (v: number) => Math.round(v * 10) / 10
const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v))

function stdDev(values: number[], mean: number): number {
  if (values.length < 2) return 0
  const variance = values.reduce((acc, v) => acc + (v - mean) ** 2, 0) / (values.length - 1)
  return Math.sqrt(variance)
}

/**
 * Computes time-domain HRV metrics (RMSSD, SDNN, pNN50) from R-R interval arrays
 * or fallback beat-to-beat estimates derived from BPM readings.
 */
export function computeHrvMetrics(readings: Pick<Reading, 'bpm' | 'rr_intervals'>[]) {
  const rrList: number[] = []
  const successiveDiffs: number[] = []

  for (const r of readings) {
    const rr = r.rr_intervals
    if (Array.isArray(rr) && rr.length >= 2) {
      for (let i = 0; i < rr.length; i++) {
        const val = rr[i]
        if (Number.isFinite(val) && val >= 250 && val <= 2000) {
          rrList.push(val)
          if (i > 0 && Number.isFinite(rr[i - 1])) {
            successiveDiffs.push(Math.abs(val - rr[i - 1]))
          }
        }
      }
    }
  }

  // Fallback to successive reading-derived NN intervals if raw rr_intervals are unavailable
  if (rrList.length < 4 && readings.length >= 3) {
    const derived = readings
      .filter((r) => r.bpm > 25 && r.bpm < 240)
      .map((r) => 60_000 / r.bpm)
    for (let i = 0; i < derived.length; i++) {
      rrList.push(derived[i])
      if (i > 0) successiveDiffs.push(Math.abs(derived[i] - derived[i - 1]))
    }
  }

  if (rrList.length < 2 || successiveDiffs.length < 1) {
    return { rmssdMs: null, sdnnMs: null, pnn50Pct: null }
  }

  const meanRr = rrList.reduce((a, b) => a + b, 0) / rrList.length
  const sdnnMs = Math.round(stdDev(rrList, meanRr))
  const rmssdMs = Math.round(
    Math.sqrt(successiveDiffs.reduce((acc, d) => acc + d * d, 0) / successiveDiffs.length),
  )
  const over50 = successiveDiffs.filter((d) => d > 50).length
  const pnn50Pct = round1((over50 / successiveDiffs.length) * 100)

  return { rmssdMs, sdnnMs, pnn50Pct }
}

/** Ordinary least-squares BPM slope expressed as bpm change per 7 days. */
export function computeWeeklyTrend(readings: Pick<Reading, 'recorded_at' | 'bpm'>[]): number | null {
  if (readings.length < 6) return null
  const firstMs = Date.parse(readings[0].recorded_at)
  const lastMs = Date.parse(readings[readings.length - 1].recorded_at)
  const spanDays = (lastMs - firstMs) / 86_400_000
  if (spanDays < 0.25) return null

  const xs = readings.map((r) => (Date.parse(r.recorded_at) - firstMs) / (7 * 86_400_000))
  const ys = readings.map((r) => r.bpm)
  const meanX = xs.reduce((a, b) => a + b, 0) / xs.length
  const meanY = ys.reduce((a, b) => a + b, 0) / ys.length

  let num = 0
  let den = 0
  for (let i = 0; i < xs.length; i++) {
    const dx = xs[i] - meanX
    num += dx * (ys[i] - meanY)
    den += dx * dx
  }
  if (den < 1e-6) return 0
  return round1(clamp(num / den, -25, 25))
}

/**
 * Full longitudinal analysis for one patient over the provided readings window.
 */
export function analyzePatientVariability(
  patient: Pick<Patient, 'bpm_low' | 'bpm_high' | 'mode'>,
  readings: Reading[],
  vitals?: Vitals | null,
  alerts: Pick<Alert, 'status' | 'created_at'>[] = [],
  now = Date.now(),
): ClinicalAnalysis {
  const sorted = [...readings].sort((a, b) => Date.parse(a.recorded_at) - Date.parse(b.recorded_at))
  const bpms = sorted.map((r) => r.bpm).filter((n) => Number.isFinite(n) && n > 0)

  if (bpms.length === 0) {
    return {
      sampleCount: 0,
      meanBpm: vitals?.bpm ?? null,
      minBpm: vitals?.bpm ?? null,
      maxBpm: vitals?.bpm ?? null,
      bpmStdDev: null,
      rmssdMs: vitals?.hrv ?? null,
      sdnnMs: null,
      pnn50Pct: null,
      dayMeanBpm: null,
      nightMeanBpm: null,
      nocturnalDipPct: null,
      trendBpmPerWeek: null,
      anomalyRatePct: null,
      stabilityScore: 82,
      riskLevel: 'Stable',
      findings: ['Awaiting longitudinal history samples for trend breakdown.'],
    }
  }

  const mean = bpms.reduce((a, b) => a + b, 0) / bpms.length
  const meanBpm = Math.round(mean)
  const minBpm = Math.min(...bpms)
  const maxBpm = Math.max(...bpms)
  const bpmStdDev = round1(stdDev(bpms, mean))

  const { rmssdMs, sdnnMs, pnn50Pct } = computeHrvMetrics(sorted)

  const dayBpms: number[] = []
  const nightBpms: number[] = []
  let anomalies = 0
  for (const r of sorted) {
    const h = new Date(r.recorded_at).getHours()
    if (h >= 22 || h < 7) nightBpms.push(r.bpm)
    else dayBpms.push(r.bpm)
    if (r.is_anomaly || r.bpm < patient.bpm_low || r.bpm > patient.bpm_high || r.bpm > 110 || r.bpm < 50) {
      anomalies++
    }
  }

  const dayMeanBpm = dayBpms.length ? Math.round(dayBpms.reduce((a, b) => a + b, 0) / dayBpms.length) : null
  const nightMeanBpm = nightBpms.length ? Math.round(nightBpms.reduce((a, b) => a + b, 0) / nightBpms.length) : null
  const nocturnalDipPct =
    dayMeanBpm && nightMeanBpm && dayMeanBpm > 0
      ? round1(((dayMeanBpm - nightMeanBpm) / dayMeanBpm) * 100)
      : null

  const trendBpmPerWeek = computeWeeklyTrend(sorted)
  const anomalyRatePct = round1((anomalies / sorted.length) * 100)

  const recentAlerts = alerts.filter((a) => now - Date.parse(a.created_at) <= 30 * 86_400_000)
  const activeAlerts = recentAlerts.filter((a) => a.status === 'active').length

  let penalty = 0
  penalty += Math.min(24, anomalyRatePct * 1.4)
  if (rmssdMs != null && rmssdMs < 28) penalty += 14
  else if (rmssdMs != null && rmssdMs < 38) penalty += 6
  if (nocturnalDipPct != null && nocturnalDipPct < 5) penalty += 8
  if (vitals?.stress != null && vitals.stress >= 55) penalty += 10
  if (vitals?.tremor_score != null && vitals.tremor_score >= 20) penalty += 8
  if (vitals?.seizure_risk != null && vitals.seizure_risk >= 15) penalty += 10
  penalty += activeAlerts * 8 + Math.min(12, recentAlerts.length * 1.5)

  const stabilityScore = Math.round(clamp(100 - penalty, 22, 99))
  const riskLevel: ClinicalAnalysis['riskLevel'] =
    stabilityScore >= 80 ? 'Stable' : stabilityScore >= 62 ? 'Monitor' : 'Elevated risk'

  const findings: string[] = []
  if (rmssdMs != null) {
    findings.push(
      rmssdMs >= 40
        ? `RMSSD ${rmssdMs} ms indicates healthy autonomic recovery`
        : rmssdMs >= 28
          ? `RMSSD ${rmssdMs} ms shows moderate autonomic reserve`
          : `Reduced RMSSD (${rmssdMs} ms) suggests elevated physiological load`,
    )
  }
  if (nocturnalDipPct != null) {
    findings.push(
      nocturnalDipPct >= 8
        ? `Nocturnal heart rate dip of ${nocturnalDipPct}% reflects normal circadian rest`
        : `Blunted nocturnal dip (${nocturnalDipPct}%) worth monitoring overnight`,
    )
  }
  if (trendBpmPerWeek != null) {
    findings.push(
      Math.abs(trendBpmPerWeek) < 1.5
        ? `Long-term pulse baseline steady (${trendBpmPerWeek >= 0 ? '+' : ''}${trendBpmPerWeek} bpm/wk)`
        : `Pulse trending ${trendBpmPerWeek > 0 ? 'upward' : 'downward'} (${trendBpmPerWeek > 0 ? '+' : ''}${trendBpmPerWeek} bpm/wk)`,
    )
  }
  if (anomalyRatePct > 4) {
    findings.push(`${anomalyRatePct}% of readings fell outside calm resting bounds`)
  }

  return {
    sampleCount: sorted.length,
    meanBpm,
    minBpm,
    maxBpm,
    bpmStdDev,
    rmssdMs,
    sdnnMs,
    pnn50Pct,
    dayMeanBpm,
    nightMeanBpm,
    nocturnalDipPct,
    trendBpmPerWeek,
    anomalyRatePct,
    stabilityScore,
    riskLevel,
    findings: findings.slice(0, 4),
  }
}

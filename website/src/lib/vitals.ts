// Pure rules about vitals and the numbers behind every chart.

export type FeedState = 'off' | 'calculating' | 'live' | 'nosignal'
export type BpmStatus = 'normal' | 'warning' | 'critical'

export const CALCULATING_MS = 4000
export const STALE_MS = 60_000
export const ACTIVE_SESSION_MS = 3 * 3_600_000

/**
 * Only patients logged into the patient panel within the last 3 hours stay active
 * automatically, unless an administrator explicitly switched monitoring on afterwards.
 */
export function isSessionActive(
  p: { monitor_enabled: boolean; monitor_enabled_at?: string | null; last_active?: string | null },
  now = Date.now(),
): boolean {
  if (!p.monitor_enabled) return false
  if (p.last_active === undefined) return true
  const lastActiveMs = p.last_active ? Date.parse(p.last_active) : 0
  const enabledMs = p.monitor_enabled_at ? Date.parse(p.monitor_enabled_at) : 0
  const recentPatientSession = lastActiveMs > 0 && now - lastActiveMs <= ACTIVE_SESSION_MS
  const adminTurnedOnAfter = enabledMs > lastActiveMs
  return recentPatientSession || adminTurnedOnAfter
}

export function feedState(
  p: { monitor_enabled: boolean; monitor_enabled_at?: string | null; last_active?: string | null },
  vitals?: { updated_at: string } | null,
  now = Date.now(),
): FeedState {
  if (!isSessionActive(p, now)) return 'off'
  if (p.monitor_enabled_at && now - Date.parse(p.monitor_enabled_at) < CALCULATING_MS) return 'calculating'
  return vitals && now - Date.parse(vitals.updated_at) < STALE_MS ? 'live' : 'nosignal'
}

/** Critical limits are per patient; the care team can change them. */
export function bpmStatus(bpm: number, limits?: { bpm_low?: number; bpm_high?: number }): BpmStatus {
  if (bpm < (limits?.bpm_low ?? 50) || bpm > (limits?.bpm_high ?? 130)) return 'critical'
  if (bpm < 60 || bpm > 100) return 'warning'
  return 'normal'
}

const dayKey = (d: Date) => `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`
const lastDays = (days: number, now: Date) =>
  Array.from({ length: days }, (_, i) => new Date(now.getFullYear(), now.getMonth(), now.getDate() - (days - 1 - i)))
const dayLabel = (d: Date) => d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' })

export function countByDay(rows: { created_at: string }[], days: number, now = new Date()) {
  const keys = rows.map((r) => dayKey(new Date(r.created_at)))
  return lastDays(days, now).map((d) => ({ label: dayLabel(d), value: keys.filter((k) => k === dayKey(d)).length }))
}

/** Average minutes from alert to resolution, by the day the alert was raised. null = nothing resolved. */
export function responseByDay(rows: { created_at: string; resolved_at?: string | null }[], days: number, now = new Date()) {
  return lastDays(days, now).map((d) => {
    const mins = rows
      .filter((r) => r.resolved_at && dayKey(new Date(r.created_at)) === dayKey(d))
      .map((r) => (Date.parse(r.resolved_at!) - Date.parse(r.created_at)) / 60_000)
    return { label: dayLabel(d), value: mins.length ? Math.round(mins.reduce((a, b) => a + b, 0) / mins.length) : null }
  })
}

export function bpmBuckets(bpms: number[]) {
  const bands: [string, (n: number) => boolean][] = [
    ['<50', (n) => n < 50],
    ['50 to 60', (n) => n >= 50 && n < 60],
    ['60 to 80', (n) => n >= 60 && n < 80],
    ['80 to 100', (n) => n >= 80 && n < 100],
    ['100 to 120', (n) => n >= 100 && n <= 120],
    ['>120', (n) => n > 120],
  ]
  return bands.map(([label, test]) => ({ label, value: bpms.filter(test).length }))
}

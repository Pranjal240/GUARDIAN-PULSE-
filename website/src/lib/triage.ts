// Early-warning scoring from the newest readings, open alerts and messages. Vital-sign bands follow
// NEWS2 (Royal College of Physicians). It says who to look at first; it is not a diagnosis.
import type { AlertType, Vitals } from './data'

export type Level = 'critical' | 'high' | 'watch' | 'stable' | 'unknown'
export interface Signals {
  /** live readings only; null when the monitor is off or silent */
  vitals: Partial<Vitals> | null
  /** this patient's own heart rate limits */
  low?: number
  high?: number
  alerts?: { type: AlertType; status: string }[]
  needsSupport?: boolean
  cameraOn?: boolean
  /** newest message written by the patient */
  lastMessage?: string | null
}
export interface Triage { score: number; level: Level; reasons: string[]; /** NEWS2 points, when there are readings */ news: number | null }

type Bands = [upTo: number, points: number][]
const NEWS: { key: 'resp_rate' | 'spo2' | 'body_temp' | 'bp_sys' | 'bpm'; bands: Bands; say: (v: number) => string }[] = [
  { key: 'spo2', bands: [[91, 3], [93, 2], [95, 1], [Infinity, 0]], say: (v) => `Oxygen ${v}%` },
  { key: 'resp_rate', bands: [[8, 3], [11, 1], [20, 0], [24, 2], [Infinity, 3]], say: (v) => `Breathing ${v} a minute` },
  { key: 'bp_sys', bands: [[90, 3], [100, 2], [110, 1], [219, 0], [Infinity, 3]], say: (v) => `Upper blood pressure ${v}` },
  { key: 'bpm', bands: [[40, 3], [50, 1], [90, 0], [110, 1], [130, 2], [Infinity, 3]], say: (v) => `Heart rate ${v}` },
  // stored in Fahrenheit, banded in Celsius
  { key: 'body_temp', bands: [[35, 3], [36, 1], [38, 0], [39, 1], [Infinity, 2]], say: (v) => `Temperature ${v} °C` },
]

const ALERTS: Partial<Record<AlertType, [points: number, say: string]>> = {
  cardiac: [45, 'Cardiac alert is open'], seizure: [45, 'Seizure alert is open'], panic: [20, 'Panic alert is open'],
  ptsd: [20, 'PTSD alert is open'], parkinson: [15, 'Parkinson alert is open'], general: [10, 'Alert is open'], support_request: [12, 'Asked for support'],
}

export function assess(s: Signals): Triage {
  const reasons: { points: number; text: string }[] = []
  let score = 0
  let floor = 0
  const add = (points: number, text: string) => { score += points; reasons.push({ points, text }) }

  const open = (s.alerts ?? []).filter((a) => a.status === 'active')
  const sos = open.some((a) => a.type === 'emergency_sos')
  if (sos) { floor = 100; reasons.push({ points: 200, text: 'SOS emergency is open' }) }
  for (const type of new Set(open.map((a) => a.type))) { const a = ALERTS[type]; if (a) add(a[0], a[1]) }
  if (s.needsSupport && !open.some((a) => a.type === 'support_request')) add(12, 'Asking for support')
  if (s.cameraOn) add(40, 'Emergency camera is on')
  const word = s.lastMessage ? urgentWords(s.lastMessage) : null
  if (word) add(45, `Message mentions “${word}”`)

  const v = s.vitals
  let news: number | null = null
  if (v) {
    news = 0
    const outside = v.bpm != null && ((s.high != null && v.bpm > s.high) || (s.low != null && v.bpm < s.low))
    let single = false
    for (const n of NEWS) {
      const raw = v[n.key]
      if (raw == null) continue
      const value = n.key === 'body_temp' ? Math.round(((raw - 32) * 50) / 9) / 10 : raw
      const points = n.bands.find(([upTo]) => value <= upTo)![1]
      news += points
      single ||= points === 3
      // the patient's own limit says it better than the general band
      if (points && !(n.key === 'bpm' && outside)) reasons.push({ points: points * 10, text: n.say(value) })
    }
    score += news * 7
    if (single || news >= 5) floor = Math.max(floor, 45)
    if (news >= 7) floor = Math.max(floor, 75)
    if (outside) {
      const above = s.high != null && v.bpm! > s.high
      add(20, `Heart rate ${v.bpm} is ${above ? 'above' : 'below'} their limit of ${above ? s.high : s.low}`)
      floor = Math.max(floor, 45)
    }
    if ((v.seizure_risk ?? 0) >= 15) add(8, 'Seizure risk is raised')
    if ((v.panic_score ?? 0) >= 50) add(8, 'Panic score is high')
    if ((v.tremor_score ?? 0) >= 20) add(5, 'Tremor is raised')
    if ((v.stress ?? 0) >= 60) add(5, 'Stress is high')
  }

  score = Math.min(100, Math.max(score, floor))
  // a message with alarming words ranks high even when nothing else is known
  if (word) score = Math.max(score, 45)
  const level: Level = score >= 70 ? 'critical' : score >= 40 ? 'high' : score >= 7 ? 'watch' : v ? 'stable' : 'unknown'
  return { score, level, news, reasons: reasons.sort((a, b) => b.points - a.points).slice(0, 4).map((r) => r.text) }
}

export interface Forecast { trend: 'rising' | 'falling' | 'steady' | 'variable'; minutesToLimit: number | null; text: string }

/** Where the heart rate is heading, from the last quarter hour. Null when there is too little recent data. */
export function forecast(readings: { recorded_at: string; bpm: number }[], low: number, high: number, now = Date.now()): Forecast | null {
  const rows = readings.map((r) => ({ t: Date.parse(r.recorded_at) / 60_000, y: r.bpm })).filter((r) => r.y > 0).sort((a, b) => a.t - b.t)
  const last = rows.at(-1)
  if (!last || now / 60_000 - last.t > 10) return null
  const recent = rows.filter((r) => last.t - r.t <= 15)
  if (recent.length < 8 || last.t - recent[0].t < 3) return null

  const mean = (f: (r: (typeof recent)[number]) => number) => recent.reduce((s, r) => s + f(r), 0) / recent.length
  const mx = mean((r) => r.t), my = mean((r) => r.y)
  const sxx = mean((r) => (r.t - mx) ** 2), syy = mean((r) => (r.y - my) ** 2), sxy = mean((r) => (r.t - mx) * (r.y - my))
  const slope = sxy / sxx
  const fitted = my + slope * (last.t - mx)
  const fit = syy ? sxy ** 2 / (sxx * syy) : 1
  const now_ = Math.round(fitted)

  if (Math.abs(slope) < 0.5) return { trend: 'steady', minutesToLimit: null, text: `Heart rate steady around ${now_}` }
  // a poor fit means the line says little about what comes next
  if (fit < 0.35) return { trend: 'variable', minutesToLimit: null, text: `Heart rate is up and down around ${now_}, with no clear direction` }
  const trend = slope > 0 ? 'rising' : 'falling'
  const limit = slope > 0 ? high : low
  const left = (limit - fitted) / slope
  const pace = `${trend === 'rising' ? 'Rising' : 'Falling'} about ${Math.max(1, Math.round(Math.abs(slope)))} a minute`
  if (left <= 0) return { trend, minutesToLimit: 0, text: `${pace} and already past the limit of ${limit}` }
  // outside the other limit and heading back
  if (slope < 0 && fitted > high) return { trend, minutesToLimit: 0, text: `${pace}, still above the limit of ${high}` }
  if (slope > 0 && fitted < low) return { trend, minutesToLimit: 0, text: `${pace}, still below the limit of ${low}` }
  if (left > 60) return { trend, minutesToLimit: null, text: `${pace}, still well inside the limits` }
  const minutes = Math.ceil(left)
  return { trend, minutesToLimit: minutes, text: `${pace}; could pass ${limit} in about ${minutes} min if it continues` }
}

const URGENT_PATTERNS = [
  /chest (pain|pressure|tightness)/i, /(can'?t|cannot|not able to|unable to|hard to|difficulty) breath\w*/i, /short(ness)? of breath|breathless/i,
  /faint(ed|ing)?\b|passed out|unconscious|collaps\w+/i, /seizure|\bfits?\b(?= (again|now|started))|stroke\b/i, /heart attack/i,
  /bleeding (a lot|heavily|badly)|heavy bleeding/i, /suicid\w*|kill myself|end my life|self[- ]harm/i, /severe pain|slurred|face (is )?(numb|drooping)/i,
  /saans nahi|seene mein dard|seene me dard/i,
]

/** The first alarming phrase in a message, unless it is plainly denied. Errs towards flagging. */
export function urgentWords(text: string): string | null {
  for (const pattern of URGENT_PATTERNS) {
    const found = pattern.exec(text)
    if (found && !/\b(no|not|without|never|don'?t have|do not have)\s+(any\s+|more\s+)?$/i.test(text.slice(0, found.index))) return found[0].toLowerCase()
  }
  return null
}

/** Ready-made replies to start from; the person edits and sends them. */
export function suggestReplies(who: 'staff' | 'patient', { level, reasons = [], lastMessage }: { level: Level; reasons?: string[]; lastMessage?: string | null }): string[] {
  const urgent = level === 'critical' || Boolean(lastMessage && urgentWords(lastMessage))
  if (who === 'patient') {
    return urgent
      ? ['Please call me now', 'Someone is with me', 'I have called 112']
      : ['I feel dizzy', 'I need a call back', 'I am feeling better now', 'I have a question about my medicine']
  }
  if (urgent) return ['If this feels like an emergency, call 112 now. I am with you and checking your readings.', 'Where are you, and is someone with you?', 'I am calling you now. Please keep your phone close.']
  if (level === 'high') {
    const heart = reasons.some((r) => /heart rate/i.test(r))
    return [
      heart ? 'Your heart rate needs attention. Sit down, rest and breathe slowly. How do you feel?' : 'Some of your readings need attention. How are you feeling right now?',
      'Any chest pain, breathlessness or dizziness?', 'Have you taken your medicines today?',
    ]
  }
  return ['Hello, I have your message. How can I help?', 'How are you feeling right now?', 'Have you taken your medicines today?', 'Thank you. I will follow up shortly.']
}

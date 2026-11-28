'use client'

// How each vital is shown and judged, for both the patient and the care team.
import { motion } from 'framer-motion'
import { Activity, AlertTriangle, Brain, Droplets, Footprints, Gauge as GaugeIcon, HeartPulse, Thermometer, Waves, Wind, Zap, type LucideIcon } from 'lucide-react'
import { useEffect, useState } from 'react'
import { Meters } from '@/components/ui/charts'
import { TONE_TEXT, type Tone } from '@/components/ui/glass'
import { RollingNumber } from '@/components/ui/rolling-number'
import { cn } from '@/lib/cn'
import type { Patient, Reading, Vitals } from '@/lib/data'
import { bpmStatus, feedState, type FeedState } from '@/lib/vitals'

/** Re-renders on a timer so "live / no signal" stays truthful without new data. */
export function useNow(ms = 6000) {
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), ms); return () => clearInterval(t) }, [ms])
  return now
}

/** What a patient's monitor is doing right now. Vitals are only returned while live. */
export function readFeed(p: Patient, now: number): { state: FeedState; vitals: Vitals | null } {
  const state = feedState(p, p.vitals, now)
  return { state, vitals: state === 'live' ? p.vitals : null }
}

/** Appends the current live BPM so trend charts match the live gauge across all panels. */
export function liveTrendPoints(readings: Reading[], vitals: Vitals | null) {
  const pts = readings.map((r) => ({ at: r.recorded_at, value: r.bpm }))
  if (vitals?.bpm == null || !vitals.updated_at) return pts
  const lastAt = pts.length ? Date.parse(pts[pts.length - 1].at) : 0
  const liveAt = Date.parse(vitals.updated_at)
  if (Number.isFinite(liveAt) && liveAt > lastAt) {
    pts.push({ at: vitals.updated_at, value: vitals.bpm })
  }
  return pts
}

export const FEED: Record<FeedState, { label: string; tone: Tone }> = {
  live: { label: 'Live', tone: 'green' },
  calculating: { label: 'Calculating', tone: 'beige' },
  nosignal: { label: 'No signal', tone: 'beige' },
  off: { label: 'Off', tone: 'red' },
}

export const bpmTone = (bpm?: number | null, limits?: { bpm_low: number; bpm_high: number }): Tone =>
  !bpm ? 'dim' : ({ normal: 'green', warning: 'beige', critical: 'red' } as const)[bpmStatus(bpm, limits)]

type Judged = [Tone, string]
type Def = { label: string; icon: LucideIcon; unit: string; read: (v: Vitals) => number | null; show?: (v: Vitals) => string; judge: (v: number) => Judged; about: string }

const band = (v: number, good: boolean, fair: boolean, words: [string, string, string]): Judged =>
  good ? ['green', words[0]] : fair ? ['beige', words[1]] : ['red', words[2]]

export const VITALS: Def[] = [
  { label: 'Blood oxygen', icon: Droplets, unit: '%', read: (v) => v.spo2, judge: (n) => band(n, n > 95, n >= 92, ['Normal', 'Slightly low', 'Low']), about: 'Oxygen carried by your blood. 96 to 100% is typical.' },
  { label: 'Blood pressure', icon: GaugeIcon, unit: 'mmHg', read: (v) => v.bp_sys, show: (v) => `${v.bp_sys}/${v.bp_dia}`, judge: (n) => band(n, n <= 120, n <= 130, ['Normal', 'Elevated', 'High']), about: 'Pressure while the heart beats over pressure while it rests.' },
  { label: 'Body temperature', icon: Thermometer, unit: '°F', read: (v) => v.body_temp, judge: (n) => band(n, n <= 99, n <= 100.4, ['Normal', 'Warm', 'Fever']), about: 'Skin-estimated body temperature.' },
  { label: 'Breathing rate', icon: Wind, unit: 'br/min', read: (v) => v.resp_rate, judge: (n) => band(n, n >= 12 && n <= 20, n >= 10 && n <= 24, ['Normal', 'Watch', 'Abnormal']), about: 'Breaths each minute. 12 to 20 is typical at rest.' },
  { label: 'Heart rate variability', icon: Activity, unit: 'ms', read: (v) => v.hrv, judge: (n) => band(n, n >= 40, n >= 25, ['Good', 'Moderate', 'Low']), about: 'Variation between beats. Higher usually means better recovery.' },
  { label: 'Stress', icon: Zap, unit: '/100', read: (v) => v.stress, judge: (n) => band(n, n < 30, n < 55, ['Low', 'Moderate', 'High']), about: 'Estimated from heart rate and its variability.' },
]

export const DIAGNOSTICS: Def[] = [
  { label: 'Heart rhythm regularity', icon: Waves, unit: '/100', read: (v) => v.heart_rhythm, judge: (n) => band(n, n > 90, n > 80, ['Normal rhythm', 'Minor irregularity', 'Irregular']), about: '' },
  { label: 'Body tremor', icon: HeartPulse, unit: '/100', read: (v) => v.tremor_score, judge: (n) => band(n, n < 10, n < 20, ['No tremor', 'Mild', 'Moderate']), about: '' },
  { label: 'Seizure risk', icon: AlertTriangle, unit: '%', read: (v) => v.seizure_risk, judge: (n) => band(n, n < 8, n < 18, ['Low', 'Moderate', 'High']), about: '' },
  { label: 'Gait stability', icon: Footprints, unit: '/100', read: (v) => v.gait_stability, judge: (n) => band(n, n >= 85, n >= 75, ['Stable', 'Fair', 'Unsteady']), about: '' },
  { label: 'Panic score', icon: Brain, unit: '/100', read: (v) => v.panic_score, judge: (n) => band(n, n < 15, n < 28, ['Calm', 'Raised', 'High']), about: '' },
]

export function VitalGrid({ vitals, state, className }: { vitals: Vitals | null; state: FeedState; className?: string }) {
  const [open, setOpen] = useState<string | null>(null)
  return (
    <div className={cn('grid grid-cols-2 gap-3 md:grid-cols-3', className)}>
      {VITALS.map((d, i) => {
        const n = vitals ? d.read(vitals) : null
        const [tone, word] = n == null ? (['dim', FEED[state === 'live' ? 'nosignal' : state].label] as Judged) : d.judge(Number(n))
        const emptyLabel = state === 'calculating' ? '…' : 'No data'
        const isBp = d.label === 'Blood pressure'
        const decimals = d.label === 'Body temperature' ? 1 : 0
        const expanded = open === d.label
        return (
          <motion.button key={d.label} type="button" aria-expanded={expanded} onClick={() => setOpen(expanded ? null : d.label)}
            initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: i * 0.04 }} whileHover={{ y: -3 }}
            className="glass flex cursor-pointer flex-col p-4 text-left">
            <span className="flex items-center justify-between gap-2"><d.icon className={cn('size-5', TONE_TEXT[tone])} />
              <span className={cn('text-[10.5px] font-bold tracking-wider uppercase', TONE_TEXT[tone])}>{word}</span></span>
            <span className={cn('mt-3 flex flex-wrap items-baseline font-mono font-bold', n == null ? 'text-lg text-muted' : 'text-2xl sm:text-3xl')}>
              {n == null ? (
                <span>{emptyLabel}</span>
              ) : isBp && vitals ? (
                <span><RollingNumber value={vitals.bp_sys} />/<RollingNumber value={vitals.bp_dia} /></span>
              ) : (
                <RollingNumber value={Number(n)} decimals={decimals} fallback={emptyLabel} />
              )}
              <small className="ml-1 text-xs font-medium text-muted">{d.unit}</small>
            </span>
            <span className="mt-1 text-xs text-muted">{d.label}</span>
            {expanded && <motion.span initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="mt-2 border-t border-black/10 pt-2 text-xs leading-relaxed text-muted">{d.about}</motion.span>}
          </motion.button>
        )
      })}
    </div>
  )
}

export function Diagnostics({ vitals }: { vitals: Vitals | null }) {
  if (!vitals) return <p className="well p-4 text-sm text-muted">Analysis appears while the monitor is live.</p>
  return (
    <Meters rows={DIAGNOSTICS.flatMap((d) => {
      const raw = d.read(vitals)
      if (raw == null) return [] // not measured: an ECG monitor supplies no rhythm score
      const [tone, word] = d.judge(Number(raw))
      return [{ label: d.label, value: Number(raw), tone, note: word }]
    })} />
  )
}

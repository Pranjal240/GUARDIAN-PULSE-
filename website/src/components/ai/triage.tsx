'use client'

// Early warnings for the care team: who to look at first and why, and where one heart rate is heading.
import { motion } from 'framer-motion'
import { ChevronRight, Sparkles, TrendingDown, TrendingUp, Activity, ShieldCheck } from 'lucide-react'
import { openAssistant } from '@/components/ai/launcher'
import { Avatar, Badge, Card, Empty, Head } from '@/components/ui/glass'
import LiquidButton from '@/components/ui/liquid-button'
import { readFeed } from '@/components/vitals'
import { cn } from '@/lib/cn'
import { useAlerts, useReadings, type Alert, type Patient } from '@/lib/data'
import { assess, forecast, type Level } from '@/lib/triage'

const LOOK: Record<Level, { label: string; tone: 'red' | 'beige' | 'green' | 'dim'; ring: string }> = {
  critical: { label: 'Critical', tone: 'red', ring: '#bf2e28' }, high: { label: 'High', tone: 'red', ring: '#d4473f' },
  watch: { label: 'Watch', tone: 'beige', ring: '#a9822f' }, stable: { label: 'Stable', tone: 'green', ring: '#17613c' }, unknown: { label: 'No data', tone: 'dim', ring: '#8a7c69' },
}

const triageOf = (p: Patient, alerts: Alert[], now: number) =>
  assess({ vitals: readFeed(p, now).vitals, low: p.bpm_low, high: p.bpm_high, alerts: alerts.filter((a) => a.patient_id === p.id), needsSupport: p.needs_support, cameraOn: p.camera_active })

function Score({ value, level }: { value: number; level: Level }) {
  return (
    <span className="grid size-12 shrink-0 place-items-center rounded-full p-[4px]" style={{ background: `conic-gradient(${LOOK[level].ring} ${value}%, rgba(23,18,13,0.1) 0)` }}>
      <span className="grid size-full place-items-center rounded-full bg-card font-mono text-sm font-bold">{value}</span>
    </span>
  )
}

export function TriageBoard({ patients, alerts, now, onOpen }: { patients: Patient[]; alerts: Alert[]; now: number; onOpen: (id: string) => void }) {
  const all = patients.map((p) => ({ p, ...triageOf(p, alerts, now) }))
  const urgent = all.filter((x) => x.level === 'critical' || x.level === 'high' || x.level === 'watch').sort((a, b) => b.score - a.score)
  const count = (l: Level) => all.filter((x) => x.level === l).length
  return (
    <Card>
      <Head title="Who needs attention" sub="Early-warning score from live readings, alerts and requests">
        <span className="flex flex-wrap items-center gap-1.5">
          {(['critical', 'high', 'watch', 'stable'] as const).map((l) => <Badge key={l} tone={count(l) ? LOOK[l].tone : 'dim'}>{count(l)} {LOOK[l].label}</Badge>)}
        </span>
        <LiquidButton size="sm" variant="solid" onClick={() => openAssistant('Who needs attention right now, why, and what should I check first?')}><Sparkles className="size-3.5" />Ask AI</LiquidButton>
      </Head>
      {!urgent.length ? <Empty icon={ShieldCheck} title="Everyone looks steady" text="Nobody with live readings or an open alert needs a look right now." /> : (
        <ul className="grid gap-2 lg:grid-cols-2">
          {urgent.slice(0, 6).map(({ p, score, level, reasons }, i) => (
            <motion.li key={p.id} initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: i * 0.04 }}>
              <button type="button" onClick={() => onOpen(p.id)} className={cn('pressable well flex w-full cursor-pointer items-center gap-3 p-3 text-left hover:!border-green/50', level === 'critical' && '!border-red/50 bg-red/[0.07]')}>
                <Score value={score} level={level} />
                <Avatar name={p.name} url={p.avatar_url} size={36} />
                <span className="min-w-0 flex-1">
                  <span className="flex items-center gap-2"><b className="truncate text-sm">{p.name}</b><Badge tone={LOOK[level].tone}>{LOOK[level].label}</Badge></span>
                  <span className="line-clamp-2 text-xs text-muted">{reasons.join(' · ')}</span>
                </span>
                <ChevronRight className="size-4 shrink-0 text-muted" />
              </button>
            </motion.li>
          ))}
        </ul>
      )}
      <p className="mt-3 text-[11px] text-muted">Based on NEWS2 vital-sign bands and each patient’s limits. A prompt to look, not a diagnosis.</p>
    </Card>
  )
}

/** One patient: the risk, why, and the heart rate trend of the last quarter hour. */
export function Outlook({ patient, now }: { patient: Patient; now: number }) {
  const { data: alerts } = useAlerts(patient.id)
  const { data: readings } = useReadings(patient.id, 1)
  const t = triageOf(patient, alerts ?? [], now)
  const ahead = readFeed(patient, now).state === 'live' && readings ? forecast(readings, patient.bpm_low, patient.bpm_high, now) : null
  const Trend = ahead?.trend === 'rising' ? TrendingUp : ahead?.trend === 'falling' ? TrendingDown : Activity
  return (
    <section aria-label="Early warning" className={cn('well p-3.5', t.level === 'critical' && '!border-red/50 bg-red/[0.07]')}>
      <div className="flex items-center gap-3">
        <Score value={t.score} level={t.level} />
        <div className="min-w-0 flex-1">
          <p className="flex items-center gap-2 text-sm font-bold">Early warning <Badge tone={LOOK[t.level].tone}>{LOOK[t.level].label}</Badge></p>
          <p className="text-xs text-muted">{t.reasons.join(' · ') || (t.level === 'unknown' ? 'No live readings to judge from.' : 'Readings are inside the usual bands.')}</p>
        </div>
      </div>
      {ahead && <p className={cn('mt-2.5 flex items-start gap-2 text-[13px] font-semibold', ahead.minutesToLimit != null && 'text-blood')}><Trend className="mt-0.5 size-4 shrink-0" />{ahead.text}</p>}
      <LiquidButton size="sm" className="mt-3 w-full" onClick={() => openAssistant(`How is ${patient.name} doing, and what should I check next?`)}><Sparkles className="size-3.5" />Ask AI about this patient</LiquidButton>
    </section>
  )
}

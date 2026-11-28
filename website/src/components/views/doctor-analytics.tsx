'use client'

// Doctor longitudinal clinical analytics: multi-week HRV (RMSSD/SDNN/pNN50),
// circadian dipping, trend slopes, and per-patient stability scoring.
import { Activity, ChevronRight, Clock, HeartPulse, TrendingUp, Users } from 'lucide-react'
import { useMemo, useState } from 'react'
import ActivityFeed from '@/components/activity'
import { ALERT } from '@/components/alert-meta'
import { useStaff } from '@/components/staff/shell'
import { Bars, Meters } from '@/components/ui/charts'
import { Loading } from '@/components/ui/ecg-loader'
import { Avatar, Badge, Card, Empty, Head, Kpi, Problem, Segment } from '@/components/ui/glass'
import { FEED, readFeed, useNow } from '@/components/vitals'
import { analyzePatientVariability } from '@/lib/clinical'
import { useAlerts, useCohortReadings, usePatients, type AlertType, type Reading } from '@/lib/data'
import { bpmBuckets, countByDay, responseByDay } from '@/lib/vitals'

export default function DoctorAnalytics() {
  const { openPatient } = useStaff()
  const { data: patients, error } = usePatients()
  const { data: alerts, error: alertError } = useAlerts()
  const [days, setDays] = useState<'7' | '30' | '90' | '365'>('90')
  const now = useNow(10_000)

  const patientIds = useMemo(() => (patients ?? []).map((p) => p.id), [patients])
  const hours = Math.min(2160, Number(days) * 24)
  const { data: cohortReadings } = useCohortReadings(patientIds, hours)

  const readingsByPatient = useMemo(() => {
    const map = new Map<string, Reading[]>()
    for (const r of cohortReadings ?? []) {
      const pid = r.patient_id
      if (!pid) continue
      const list = map.get(pid) ?? []
      list.push(r)
      map.set(pid, list)
    }
    return map
  }, [cohortReadings])

  const analyses = useMemo(() => {
    if (!patients || !alerts) return []
    return patients
      .map((p) => {
        const feed = readFeed(p, now)
        const pReadings = readingsByPatient.get(p.id) ?? []
        const pAlerts = alerts.filter((a) => a.patient_id === p.id)
        const calc = analyzePatientVariability(p, pReadings, p.vitals, pAlerts, now)
        return { p, feed, calc }
      })
      .sort((a, b) => a.calc.stabilityScore - b.calc.stabilityScore)
  }, [patients, alerts, readingsByPatient, now])

  if (error || alertError) return <Problem message={(error ?? alertError)!} />
  if (!patients || !alerts) return <Loading />

  const n = Number(days)
  const today = new Date(now)
  const since = now - n * 86_400_000
  const recent = alerts.filter((a) => Date.parse(a.created_at) >= since)
  const live = analyses.filter((a) => a.feed.state === 'live')

  const rmssdValues = analyses.map((a) => a.calc.rmssdMs).filter((v): v is number => v != null)
  const meanRmssd = rmssdValues.length ? Math.round(rmssdValues.reduce((s, v) => s + v, 0) / rmssdValues.length) : null

  const meanBpmValues = analyses.map((a) => a.calc.meanBpm).filter((v): v is number => v != null)
  const cohortMeanBpm = meanBpmValues.length ? Math.round(meanBpmValues.reduce((s, v) => s + v, 0) / meanBpmValues.length) : null

  const answered = recent.filter((a) => a.resolved_at)
  const avgResponse = answered.length
    ? Math.round(answered.reduce((s, a) => s + (Date.parse(a.resolved_at!) - Date.parse(a.created_at)) / 60_000, 0) / answered.length)
    : null

  const stableCount = analyses.filter((a) => a.calc.riskLevel === 'Stable').length
  const monitorCount = analyses.filter((a) => a.calc.riskLevel === 'Monitor').length
  const elevatedCount = analyses.filter((a) => a.calc.riskLevel === 'Elevated risk').length

  const types = (Object.keys(ALERT) as AlertType[])
    .map((t) => ({ label: ALERT[t].label, value: recent.filter((a) => a.type === t).length, tone: ALERT[t].tone }))
    .filter((r) => r.value)
    .sort((a, b) => b.value - a.value)

  const bands = bpmBuckets(live.map((a) => a.feed.vitals?.bpm ?? 0))

  return (<>
    <div className="flex flex-wrap items-center justify-between gap-3">
      <p className="text-sm text-muted">Longitudinal HRV, circadian dipping, and multi-week pulse variability across your patients.</p>
      <Segment
        label="History window"
        value={days}
        onChange={setDays}
        options={[
          { id: '7', label: '7 days' },
          { id: '30', label: '30 days' },
          { id: '90', label: '90 days' },
          { id: '365', label: '1 year' },
        ]}
      />
    </div>

    <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
      <Kpi icon={Users} tone="beige" label="Assigned patients" value={patients.length} foot={`${live.length} active within 3h`} />
      <Kpi icon={Activity} tone="green" delay={0.05} label="Cohort RMSSD" value={meanRmssd} suffix="ms" foot="Vagal recovery index" />
      <Kpi icon={HeartPulse} tone="ink" delay={0.1} label="Long-term mean HR" value={cohortMeanBpm} suffix="bpm" foot={`Across ${days === '365' ? '90d+' : `${days}d`} history`} />
      <Kpi icon={Clock} delay={0.15} label="Average response" value={avgResponse} suffix="min" foot={answered.length ? `${answered.length} resolved alerts` : 'No resolved alerts yet'} />
    </div>

    <Card>
      <Head
        title="Patient variability & clinical algorithms"
        sub={`Computed over ${days === '365' ? 'up to 90 days' : `the last ${days} days`} · lowest stability shown first`}
      />
      {!cohortReadings ? <Loading /> : analyses.length === 0 ? (
        <Empty icon={TrendingUp} title="No assigned patients" text="Patients assigned to you appear here with their long-term calculations." />
      ) : (
        <ul className="space-y-2.5">
          {analyses.map(({ p, feed, calc }) => {
            const riskTone = calc.riskLevel === 'Stable' ? 'green' : calc.riskLevel === 'Monitor' ? 'beige' : 'red'
            return (
              <li key={p.id}>
                <button
                  type="button"
                  onClick={() => openPatient(p.id)}
                  className="well flex w-full cursor-pointer flex-wrap items-center gap-x-5 gap-y-3 p-3.5 text-left transition-colors hover:!border-green/50"
                >
                  <div className="flex min-w-[210px] flex-1 items-center gap-3">
                    <Avatar name={p.name} url={p.avatar_url} size={42} />
                    <span className="min-w-0">
                      <span className="flex items-center gap-2">
                        <b className="truncate text-sm">{p.name}</b>
                        <Badge tone={FEED[feed.state].tone} live={feed.state === 'live'}>{FEED[feed.state].label}</Badge>
                      </span>
                      <span className="mt-0.5 block truncate text-xs text-muted">
                        {calc.findings[0] ?? `${calc.sampleCount} readings analyzed`}
                      </span>
                    </span>
                  </div>

                  <dl className="grid grid-cols-3 gap-4 text-center sm:grid-cols-5">
                    <div>
                      <dt className="text-[10px] font-semibold text-muted uppercase">Mean / σ</dt>
                      <dd className="font-mono text-xs font-bold">{calc.meanBpm ?? '—'} <span className="text-muted">±{calc.bpmStdDev ?? '—'}</span></dd>
                    </div>
                    <div>
                      <dt className="text-[10px] font-semibold text-muted uppercase">Range</dt>
                      <dd className="font-mono text-xs font-bold">{calc.minBpm != null ? `${calc.minBpm}–${calc.maxBpm}` : '—'}</dd>
                    </div>
                    <div>
                      <dt className="text-[10px] font-semibold text-muted uppercase">RMSSD / SDNN</dt>
                      <dd className="font-mono text-xs font-bold">{calc.rmssdMs ?? '—'} / {calc.sdnnMs ?? '—'} <span className="text-muted">ms</span></dd>
                    </div>
                    <div className="hidden sm:block">
                      <dt className="text-[10px] font-semibold text-muted uppercase">Night dip</dt>
                      <dd className="font-mono text-xs font-bold">{calc.nocturnalDipPct != null ? `${calc.nocturnalDipPct}%` : '—'}</dd>
                    </div>
                    <div className="hidden sm:block">
                      <dt className="text-[10px] font-semibold text-muted uppercase">Trend / wk</dt>
                      <dd className="font-mono text-xs font-bold">{calc.trendBpmPerWeek != null ? `${calc.trendBpmPerWeek > 0 ? '+' : ''}${calc.trendBpmPerWeek}` : '—'}</dd>
                    </div>
                  </dl>

                  <span className="flex items-center gap-2">
                    <Badge tone={riskTone}>{calc.riskLevel} · {calc.stabilityScore}</Badge>
                    <ChevronRight className="size-4 text-muted" />
                  </span>
                </button>
              </li>
            )
          })}
        </ul>
      )}
    </Card>

    <div className="grid gap-4 xl:grid-cols-2">
      <Card>
        <Head title="Cohort stability profile" sub="Longitudinal risk classification" />
        <Meters rows={[
          { label: 'Stable (80–100)', value: stableCount, tone: 'green' },
          { label: 'Monitor closely (62–79)', value: monitorCount, tone: 'beige' },
          { label: 'Elevated risk (<62)', value: elevatedCount, tone: 'red' },
        ]} />
      </Card>
      <Card delay={0.05}>
        <Head title="Heart rate distribution" sub="Currently active monitors, beats per minute" />
        <Bars data={bands} unit="patients" label="Heart rate distribution" tone={(_, i) => (['red', 'beige', 'green', 'green', 'beige', 'red'] as const)[i]} />
      </Card>
      <Card>
        <Head title="Alerts raised" sub="By day" />
        <Bars data={countByDay(recent, Math.min(n, 90), today)} unit="alerts" label="Alerts raised by day" tone={() => 'red'} />
      </Card>
      <Card delay={0.05}>
        <Head title="Response time" sub="Average minutes to mark safe, by day raised" />
        <Bars data={responseByDay(alerts, Math.min(n, 90), today)} unit="min" label="Average response time by day" tone={() => 'green'} />
      </Card>
    </div>

    <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_minmax(0,1.5fr)]">
      <Card>
        <Head title="Alert types" sub="In this period" />
        {types.length ? <Meters rows={types} /> : <p className="text-sm text-muted">No alerts in this period.</p>}
      </Card>
      <ActivityFeed limit={8} />
    </div>
  </>)
}

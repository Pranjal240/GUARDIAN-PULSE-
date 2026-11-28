'use client'

// Every number and bar here is computed from stored records.
import { Clock, Siren, Users, Wifi } from 'lucide-react'
import { useState } from 'react'
import { ALERT } from '@/components/alert-meta'
import { Bars, Meters } from '@/components/ui/charts'
import { Loading } from '@/components/ui/ecg-loader'
import { Card, Head, Kpi, Problem, Segment } from '@/components/ui/glass'
import { readFeed, useNow } from '@/components/vitals'
import { useAlerts, usePatients, type AlertType } from '@/lib/data'
import { bpmBuckets, countByDay, responseByDay } from '@/lib/vitals'

export default function Analytics() {
  const { data: patients, error } = usePatients()
  const { data: alerts, error: alertError } = useAlerts()
  const [days, setDays] = useState<'7' | '14' | '30'>('14')
  const now = useNow(10_000)
  if (error || alertError) return <Problem message={(error ?? alertError)!} />
  if (!patients || !alerts) return <Loading />

  const n = Number(days)
  const today = new Date(now)
  const since = now - n * 86_400_000
  const recent = alerts.filter((a) => Date.parse(a.created_at) >= since)
  const feeds = patients.map((p) => readFeed(p, now))
  const live = feeds.filter((f) => f.state === 'live')
  const monitored = patients.filter((p) => p.monitor_enabled).length

  const joined = countByDay(patients, n, today)
  const before = patients.length - joined.reduce((s, d) => s + d.value, 0)
  const growth = joined.map((d, i) => ({ label: d.label, value: before + joined.slice(0, i + 1).reduce((s, x) => s + x.value, 0) }))

  const answered = recent.filter((a) => a.resolved_at)
  const avgResponse = answered.length ? Math.round(answered.reduce((s, a) => s + (Date.parse(a.resolved_at!) - Date.parse(a.created_at)) / 60_000, 0) / answered.length) : null

  const types = (Object.keys(ALERT) as AlertType[])
    .map((t) => ({ label: ALERT[t].label, value: recent.filter((a) => a.type === t).length, tone: ALERT[t].tone }))
    .filter((r) => r.value).sort((a, b) => b.value - a.value)
  const hours = Array.from({ length: 24 }, (_, h) => ({ label: `${String(h).padStart(2, '0')}:00`, value: recent.filter((a) => new Date(a.created_at).getHours() === h).length }))
  const bands = bpmBuckets(live.map((f) => f.vitals!.bpm ?? 0))

  return (<>
    <div className="flex flex-wrap items-end justify-between gap-3">
      <div><h1 className="text-3xl font-bold">Analytics</h1><p className="text-sm text-muted">Platform activity and response</p></div>
      <Segment label="Period" value={days} onChange={setDays} options={[{ id: '7', label: '7 days' }, { id: '14', label: '14 days' }, { id: '30', label: '30 days' }]} />
    </div>
    <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
      <Kpi icon={Users} tone="beige" label="Total patients" value={patients.length} foot={`+${patients.length - before} in this period`} />
      <Kpi icon={Siren} tone="red" delay={0.05} label="Active alerts" value={alerts.filter((a) => a.status === 'active').length} foot={`${recent.length} raised in this period`} />
      <Kpi icon={Clock} delay={0.1} label="Average response" value={avgResponse} suffix="min" foot={answered.length ? `Across ${answered.length} resolved` : 'No resolved alerts yet'} />
      <Kpi icon={Wifi} tone="green" delay={0.15} label="Monitors live" value={live.length} suffix={`/ ${monitored}`} foot="Live out of switched on" />
    </div>
    <div className="grid gap-4 xl:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
      <Card><Head title="Patient growth" sub="Total registered patients by day" /><Bars data={growth} unit="patients" label="Total patients by day" tone={() => 'beige'} /></Card>
      <Card delay={0.05}><Head title="Device status" sub="Right now" />
        <Meters rows={[
          { label: 'Live', value: live.length, tone: 'green' },
          { label: 'Switched on, no signal', value: feeds.filter((f) => f.state === 'nosignal' || f.state === 'calculating').length, tone: 'beige' },
          { label: 'Switched off', value: feeds.filter((f) => f.state === 'off').length, tone: 'red' },
        ]} />
      </Card>
    </div>
    <div className="grid gap-4 xl:grid-cols-2">
      <Card><Head title="Alerts raised" sub="By day" /><Bars data={countByDay(recent, n, today)} unit="alerts" label="Alerts raised by day" tone={() => 'red'} /></Card>
      <Card delay={0.05}><Head title="Response time" sub="Average minutes to mark safe, by day raised" /><Bars data={responseByDay(alerts, n, today)} unit="min" label="Average response time by day" tone={() => 'green'} /></Card>
      <Card><Head title="Heart rate distribution" sub="Live patients, beats per minute" />
        <Bars data={bands} unit="patients" label="Heart rate distribution" tone={(_, i) => (['red', 'beige', 'green', 'green', 'beige', 'red'] as const)[i]} /></Card>
      <Card delay={0.05}><Head title="Alert types" sub="In this period" />{types.length ? <Meters rows={types} /> : <p className="text-sm text-muted">No alerts in this period.</p>}</Card>
    </div>
    <Card><Head title="Busiest hours" sub="When alerts are raised" /><Bars data={hours} unit="alerts" label="Alerts by hour of day" tone={() => 'beige'} /></Card>
  </>)
}

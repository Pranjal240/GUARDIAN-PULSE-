'use client'

import { AnimatePresence } from 'framer-motion'
import { CheckCheck, CheckCircle2 } from 'lucide-react'
import { useState } from 'react'
import { AlertRow } from '@/components/staff/parts'
import { Loading } from '@/components/ui/ecg-loader'
import { Card, Empty, Head, Problem, Segment } from '@/components/ui/glass'
import LiquidButton from '@/components/ui/liquid-button'
import { actions, useAlerts, usePatients, type Alert } from '@/lib/data'
import { focusIds } from '@/lib/vitals'

type Kind = 'all' | 'sos' | 'support' | 'medical'
const KIND: Record<Kind, (a: Alert) => boolean> = {
  all: () => true,
  sos: (a) => a.type === 'emergency_sos',
  support: (a) => a.type === 'support_request',
  medical: (a) => a.type !== 'emergency_sos' && a.type !== 'support_request',
}

export default function Alerts() {
  const { data: alerts, error } = useAlerts()
  const [status, setStatus] = useState<Alert['status']>('active')
  const [kind, setKind] = useState<Kind>('all')
  const [limit, setLimit] = useState(30)
  const [everyone, setEveryone] = useState(false)
  const { data: patients } = usePatients()
  const watched = focusIds(patients ?? [], alerts ?? [])
  const mine = alerts?.filter((a) => everyone || watched.has(a.patient_id))
  const inStatus = mine?.filter((a) => a.status === status) ?? []
  const open = alerts?.filter((a) => a.status === 'active') ?? []
  const clearAll = () => {
    const support = patients?.filter((p) => p.needs_support).map((p) => p.id) ?? []
    const sos = open.filter((a) => a.type === 'emergency_sos').length
    if (window.confirm(`Mark all safe? This closes ${open.length} open alert(s) and ${support.length} support request(s) for everyone${sos ? `, including ${sos} SOS emergencies` : ''}.`)) actions.markSafe(open.map((a) => a.id), support)
  }
  const shown = inStatus.filter(KIND[kind])
  const count = (s: Alert['status']) => mine?.filter((a) => a.status === s).length

  return (
    <Card>
      <Head title="Alert management" sub={everyone ? 'Every patient' : 'People signed in within 3 hours, and any open SOS'}>
        <span className="flex flex-wrap gap-2 max-sm:w-full max-sm:[&>*]:flex-1">
          <LiquidButton size="sm" onClick={() => setEveryone((v) => !v)}>{everyone ? 'Current users only' : 'Show everyone'}</LiquidButton>
          <LiquidButton size="sm" variant="accent" disabled={!open.length && !patients?.some((p) => p.needs_support)} onClick={clearAll}><CheckCheck className="size-3.5" />Mark all safe</LiquidButton>
        </span>
        <Segment label="Alert status" value={status} onChange={(v) => { setStatus(v); setLimit(30) }} options={[{ id: 'active', label: 'Active', count: count('active') }, { id: 'resolved', label: 'Resolved', count: count('resolved') }]} />
        <Segment label="Alert type" value={kind} onChange={(v) => { setKind(v); setLimit(30) }} options={[{ id: 'all', label: 'All' }, { id: 'sos', label: 'SOS' }, { id: 'support', label: 'Support' }, { id: 'medical', label: 'Medical' }]} />
      </Head>
      {error && <Problem message={error} />}
      {!alerts ? <Loading /> : shown.length === 0 ? <Empty icon={CheckCircle2} title={status === 'active' ? 'All clear' : 'No history yet'} text="No alerts match this view." /> : (
        <div className="space-y-2">
          <AnimatePresence initial={false}>{shown.slice(0, limit).map((a, i) => <AlertRow key={a.id} alert={a} index={i} />)}</AnimatePresence>
          {shown.length > limit && <div className="pt-2 text-center"><LiquidButton size="sm" onClick={() => setLimit((l) => l + 30)}>Show more ({shown.length - limit})</LiquidButton></div>}
        </div>
      )}
    </Card>
  )
}

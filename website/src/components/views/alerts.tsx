'use client'

import { AnimatePresence } from 'framer-motion'
import { CheckCircle2 } from 'lucide-react'
import { useState } from 'react'
import { AlertRow } from '@/components/staff/parts'
import { Loading } from '@/components/ui/ecg-loader'
import { Card, Empty, Head, Problem, Segment } from '@/components/ui/glass'
import LiquidButton from '@/components/ui/liquid-button'
import { useAlerts, type Alert } from '@/lib/data'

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
  const inStatus = alerts?.filter((a) => a.status === status) ?? []
  const shown = inStatus.filter(KIND[kind])
  const count = (s: Alert['status']) => alerts?.filter((a) => a.status === s).length

  return (
    <Card>
      <Head title="Alert management" sub="Updates the moment something is raised">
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

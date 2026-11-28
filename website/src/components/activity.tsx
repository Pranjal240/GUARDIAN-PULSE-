'use client'

// What has been happening, newest first: alarms, answers, messages and changes, updating by itself.
import { AnimatePresence, motion } from 'framer-motion'
import { Check, MessageSquare, ScrollText } from 'lucide-react'
import { ALERT } from '@/components/alert-meta'
import { ago } from '@/components/staff/parts'
import { useStaff } from '@/components/staff/shell'
import { Loading } from '@/components/ui/ecg-loader'
import { Badge, Card, Head } from '@/components/ui/glass'
import { useNow } from '@/components/vitals'
import { cn } from '@/lib/cn'
import { useAlerts, useAudit, useInbox, usePatients } from '@/lib/data'
import { focusIds } from '@/lib/vitals'

const TINT = { green: 'green-card', red: 'red-card', beige: 'beige-card', dim: 'ink-card', ink: 'ink-card' }

export default function ActivityFeed({ limit = 8, className }: { limit?: number; className?: string }) {
  const { openPatient } = useStaff()
  const now = useNow(5000)
  const { data: alerts } = useAlerts()
  const { data: inbox } = useInbox()
  const { data: patients } = usePatients()
  const { data: audit } = useAudit()
  const name = (id: string) => patients?.find((p) => p.id === id)?.name ?? 'A patient'
  const watched = focusIds(patients ?? [], alerts ?? [], now)

  const items = [
    ...(alerts?.filter((a) => watched.has(a.patient_id)).slice(0, 40) ?? []).flatMap((a) => {
      const meta = ALERT[a.type] ?? ALERT.general
      const who = a.patient?.name ?? name(a.patient_id)
      return [
        { key: `r${a.id}`, at: a.created_at, icon: meta.icon, tone: meta.tone, who, what: `${meta.label} raised`, id: a.patient_id },
        ...(a.resolved_at ? [{ key: `s${a.id}`, at: a.resolved_at, icon: Check, tone: 'green' as const, who, what: `${meta.label} marked safe`, id: a.patient_id }] : []),
      ]
    }),
    ...[...(inbox ?? [])].filter(([id]) => watched.has(id)).map(([id, m]) => ({ key: `m${id}${m.at}`, at: m.at, icon: MessageSquare, tone: 'beige' as const, who: name(id), what: m.body.replace(/\s*[—–]\s*/g, '. '), id })),
    // only administrators receive these rows
    ...(audit?.slice(0, 20) ?? []).filter((e) => e.action !== 'alert_resolved').map((e) => ({
      key: `a${e.id}`, at: e.created_at, icon: ScrollText, tone: 'ink' as const, who: e.target_user_name ?? e.performed_by_name ?? 'System', what: (e.details ?? e.action).replace(/\s*[—–]\s*/g, '. '), id: null as string | null,
    })),
  ].sort((a, b) => Date.parse(b.at) - Date.parse(a.at)).slice(0, limit)

  return (
    <Card delay={0.1} className={className}>
      <Head title="Activity" sub="Updates by itself"><Badge tone="green" live>Live</Badge></Head>
      {!alerts ? <Loading /> : !items.length ? <p className="well p-4 text-sm text-muted">Nothing has happened yet.</p> : (
        <ul className="grid gap-2 md:grid-cols-2">
          <AnimatePresence initial={false}>
            {items.map((item, i) => (
              <motion.li key={item.key} layout="position" initial={{ opacity: 0, y: -14, scale: 0.96 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0, scale: 0.95 }}
                transition={{ type: 'spring', stiffness: 380, damping: 30, delay: Math.min(i, 8) * 0.035 }} className="min-w-0">
                <button type="button" disabled={!item.id} onClick={() => item.id && openPatient(item.id)}
                  className={cn('well flex w-full min-w-0 items-center gap-3 p-2.5 text-left transition-transform', item.id && 'cursor-pointer hover:-translate-y-0.5 hover:!border-green/40')}>
                  <span className={cn('grid size-10 shrink-0 place-items-center rounded-xl', TINT[item.tone])}><item.icon className="size-[18px]" /></span>
                  <span className="min-w-0 flex-1"><b className="block truncate text-sm">{item.who}</b><span className="block truncate text-xs text-muted">{item.what}</span></span>
                  <span className="shrink-0 text-[11px] font-semibold text-muted">{ago(item.at, now)}</span>
                </button>
              </motion.li>
            ))}
          </AnimatePresence>
        </ul>
      )}
    </Card>
  )
}

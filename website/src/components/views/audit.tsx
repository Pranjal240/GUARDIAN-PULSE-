'use client'

import { motion } from 'framer-motion'
import { CheckCircle2, Power, PowerOff, ScrollText, Settings, ShieldCheck, ShieldX, Stethoscope, UserPlus, X, type LucideIcon } from 'lucide-react'
import { useEffect, useState } from 'react'
import { SearchField, ago } from '@/components/staff/parts'
import { Loading } from '@/components/ui/ecg-loader'
import { Card, Empty, Head, Problem, TONE_TEXT, type Tone } from '@/components/ui/glass'
import LiquidButton from '@/components/ui/liquid-button'
import SearchModal from '@/components/ui/search-modal'
import { cn } from '@/lib/cn'
import { supabase, useAudit, type AuditEntry } from '@/lib/data'

const LOOK: Record<string, [LucideIcon, Tone, string]> = {
  monitor_enabled: [Power, 'green', 'Monitoring on'], monitor_disabled: [PowerOff, 'red', 'Monitoring off'],
  admin_request_created: [UserPlus, 'beige', 'Access requested'], admin_request_approved: [ShieldCheck, 'green', 'Access approved'],
  admin_request_rejected: [ShieldX, 'red', 'Access declined'], role_changed: [ShieldCheck, 'beige', 'Access changed'],
  alert_resolved: [CheckCircle2, 'green', 'Alert resolved'], support_ended: [CheckCircle2, 'beige', 'Support closed'],
  settings_updated: [Settings, 'beige', 'Settings changed'], doctor_assigned: [Stethoscope, 'green', 'Doctor assigned'],
  doctor_unassigned: [Stethoscope, 'red', 'Doctor removed'],
}
const look = (a: string): [LucideIcon, Tone, string] => LOOK[a] ?? [ScrollText, 'dim', a.replaceAll('_', ' ')]
const title = (e: AuditEntry) => `${look(e.action)[2]}${e.target_user_name ? ` · ${e.target_user_name}` : ''}`

export default function AuditLog() {
  const { data: entries, error } = useAudit()
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState('')
  const [hits, setHits] = useState<AuditEntry[]>([])
  const [only, setOnly] = useState<AuditEntry | null>(null)

  // search the whole log in the database, not just the rows on screen
  useEffect(() => {
    if (!open) return
    let alive = true
    const t = setTimeout(async () => {
      const q = query.replace(/[,()*%\\"]/g, ' ').trim()
      let req = supabase().from('audit_log').select('*').order('created_at', { ascending: false }).limit(10)
      if (q) req = req.or(`details.ilike.%${q}%,target_user_name.ilike.%${q}%,performed_by_name.ilike.%${q}%`)
      const { data } = await req
      if (alive) setHits((data ?? []) as AuditEntry[])
    }, 180)
    return () => { alive = false; clearTimeout(t) }
  }, [open, query])

  const shown = only ? [only] : entries ?? []
  return (
    <Card>
      <Head title="Activity log" sub="Every change to access, monitoring and alerts">
        {only && <LiquidButton size="sm" onClick={() => setOnly(null)}><X className="size-3.5" />Show all</LiquidButton>}
        <SearchField placeholder="Search the log" onOpen={() => setOpen(true)} className="sm:max-w-64" />
      </Head>
      {error && <Problem message={error} />}
      {!entries ? <Loading /> : shown.length === 0 ? <Empty icon={ScrollText} title="Nothing recorded yet" /> : (
        <ol className="space-y-2">
          {shown.map((e, i) => {
            const [Icon, tone] = look(e.action)
            return (
              <motion.li key={e.id} initial={{ opacity: 0, x: -10 }} animate={{ opacity: 1, x: 0 }} transition={{ delay: Math.min(i, 15) * 0.02 }} className="well flex items-center gap-3 p-3">
                <span className={cn('grid size-10 shrink-0 place-items-center rounded-xl bg-black/5', TONE_TEXT[tone])}><Icon className="size-5" /></span>
                <span className="min-w-0 flex-1"><b className="line-clamp-2 text-sm">{title(e)}</b><span className="line-clamp-2 text-xs text-muted [overflow-wrap:anywhere]">{e.details?.replace(/\s*[—–]\s*/g, '. ')} · {e.performed_by_name ?? 'System'}</span></span>
                <time className="shrink-0 text-right text-xs text-muted" dateTime={e.created_at} title={new Date(e.created_at).toLocaleString('en-IN')}>{ago(e.created_at)}</time>
              </motion.li>
            )
          })}
        </ol>
      )}
      <SearchModal key={String(open)} modal hotkey={null} open={open} onOpenChange={setOpen} onQueryChange={setQuery} placeholder="Search by person or action"
        results={hits.map((e) => ({ name: title(e), meta: `${e.details ?? ''} ${e.performed_by_name ?? ''}`, href: String(e.id) }))}
        onSelectResult={(r) => { setOnly(hits.find((h) => String(h.id) === r.href) ?? null); setOpen(false); setQuery('') }} />
    </Card>
  )
}

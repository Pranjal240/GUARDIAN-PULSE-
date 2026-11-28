'use client'

// The care team's inbox: who is waiting, who is at risk, and the conversation itself.
import { ArrowLeft, Check, MapPin, MessageSquare, Phone, Search, MessagesSquare, Trash2, User } from 'lucide-react'
import { useState } from 'react'
import { openAssistant } from '@/components/ai/launcher'
import { CameraViewer } from '@/components/camera'
import { Chat } from '@/components/chat'
import { ago } from '@/components/staff/parts'
import { useStaff } from '@/components/staff/shell'
import { Loading } from '@/components/ui/ecg-loader'
import { Avatar, Badge, Empty, Problem, Segment } from '@/components/ui/glass'
import LiquidButton from '@/components/ui/liquid-button'
import { readFeed, useNow } from '@/components/vitals'
import { cn } from '@/lib/cn'
import { actions, useAlerts, useInbox, usePatients } from '@/lib/data'
import { byOrder } from '@/lib/order'
import { assess, urgentWords } from '@/lib/triage'
import { focusIds } from '@/lib/vitals'

export default function Support() {
  const { me, openPatient } = useStaff()
  const { data: patients, error } = usePatients()
  const { data: inbox } = useInbox()
  const { data: alerts } = useAlerts()
  const now = useNow()
  const [tab, setTab] = useState<'open' | 'all'>('open')
  const [find, setFind] = useState('')
  const [id, setId] = useState<string | null>(null)
  const current = patients?.find((p) => p.id === id)

  // "open" = asked for help or has a message nobody has read
  const watched = focusIds(patients ?? [], alerts ?? [], now)
  const isOpen = (p: { id: string; needs_support: boolean }) => watched.has(p.id) && (p.needs_support || !!inbox?.get(p.id)?.unread)
  const people = (patients ?? []).map((p) => {
    const last = inbox?.get(p.id)
    return {
      p, last,
      urgent: Boolean(last?.unread && urgentWords(last.body)),
      risk: assess({ vitals: readFeed(p, now).vitals, low: p.bpm_low, high: p.bpm_high, alerts: alerts?.filter((a) => a.patient_id === p.id), needsSupport: p.needs_support, cameraOn: p.camera_active }),
    }
  })
  const q = find.trim().toLowerCase()
  const list = people
    .filter(({ p }) => (q ? `${p.name} ${p.email ?? ''}`.toLowerCase().includes(q) : tab === 'all' || isOpen(p) || p.id === id))
    .sort((a, b) =>
      Number(b.p.camera_active) - Number(a.p.camera_active) || Number(b.urgent) - Number(a.urgent) || Number(b.p.needs_support) - Number(a.p.needs_support)
      || Number(Boolean(b.last?.unread)) - Number(Boolean(a.last?.unread)) || b.risk.score - a.risk.score
      || (b.last?.at ?? '').localeCompare(a.last?.at ?? '') || byOrder('active', now, (x: typeof a) => x.p)(a, b))

  return (
    <div className="glass grid h-[calc(100dvh-290px)] min-h-[520px] overflow-hidden lg:h-[calc(100dvh-250px)] lg:min-h-[600px] md:grid-cols-[320px_minmax(0,1fr)]">
      <div className={cn('flex min-h-0 flex-col border-black/10 md:border-r', current && 'hidden md:flex')}>
        <div className="space-y-3 border-b border-black/10 p-3">
          <Segment label="Conversations" value={tab} onChange={setTab} options={[{ id: 'open', label: 'Open', count: patients?.filter(isOpen).length }, { id: 'all', label: 'All patients' }]} />
          <label className="field flex items-center gap-2.5">
            <Search className="size-4 shrink-0 text-muted" />
            <input type="search" value={find} onChange={(e) => setFind(e.target.value)} placeholder="Find a patient" aria-label="Find a patient" className="min-w-0 flex-1 bg-transparent text-base outline-none sm:text-sm" />
          </label>
        </div>
        {error && <div className="p-3"><Problem message={error} /></div>}
        <ul className="min-h-0 flex-1 overflow-y-auto overscroll-contain">
          {!patients ? <Loading /> : list.length === 0 ? <li><Empty icon={Check} title={q ? 'Nobody found' : 'Inbox clear'} text={q ? 'Try another name.' : 'Nobody signed in during the last 3 hours is waiting. See All patients for older messages.'} /></li> : list.map(({ p, last, urgent, risk }) => (
            <li key={p.id} className="cv-row">
              <button type="button" aria-current={p.id === id} onClick={() => setId(p.id)}
                className={cn('flex w-full cursor-pointer items-center gap-3 border-b border-l-4 border-black/10 border-l-transparent py-3 pr-3 pl-2 text-left transition-colors hover:bg-black/[0.05]', urgent && 'bg-red/[0.07] !border-l-red', p.id === id && 'bg-beige/40 !border-l-green')}>
                <Avatar name={p.name} url={p.avatar_url} />
                <span className="min-w-0 flex-1">
                  <span className="flex items-baseline gap-2"><b className="min-w-0 flex-1 truncate text-sm">{p.name}</b><span className="text-[10px] text-muted">{last ? ago(last.at, now) : ''}</span></span>
                  <span className={cn('block truncate text-xs', last?.unread ? 'font-bold text-ink' : 'text-muted')}>{last?.body ?? 'No messages'}</span>
                  <span className="mt-1 flex flex-wrap gap-1.5 empty:hidden">
                    {p.camera_active && <Badge tone="red" live>Camera</Badge>}
                    {urgent && <Badge tone="red" live>Urgent words</Badge>}
                    {(risk.level === 'critical' || risk.level === 'high') && <Badge tone="red">{risk.level} risk</Badge>}
                    {p.needs_support && <Badge tone="beige">Needs help</Badge>}
                    {!!last?.unread && <Badge tone="green">{last.unread} new</Badge>}
                  </span>
                </span>
              </button>
            </li>
          ))}
        </ul>
      </div>

      {/* on phones an open conversation takes the whole screen, above the bottom bar */}
      <div className={cn('flex min-h-0 flex-col', current ? 'max-md:fixed max-md:inset-0 max-md:z-50 max-md:h-dvh max-md:bg-card' : 'hidden md:flex')}>
        {!current ? (
          <div className="grid flex-1 place-items-center"><Empty icon={MessageSquare} title="Guardian Support" text="Choose a patient to read their chat or answer a request." /></div>
        ) : (<>
          <header className="flex flex-wrap items-center gap-1 border-b border-black/10 p-2.5 max-md:pt-[max(0.625rem,env(safe-area-inset-top))] max-sm:[&_button.size-10]:!size-9">
            <LiquidButton size="icon" variant="ghost" className="md:!hidden" aria-label="Back to list" onClick={() => setId(null)}><ArrowLeft className="size-5" /></LiquidButton>
            <span className="max-[359px]:hidden"><Avatar name={current.name} url={current.avatar_url} /></span>
            <div className="min-w-[5rem] flex-1 pl-1.5"><b className="block truncate">{current.name}</b><span className="block truncate text-xs text-muted">{current.phone ?? current.email}</span></div>
            {current.phone && <LiquidButton size="icon" variant="ghost" aria-label="Call" onClick={() => window.location.assign(`tel:${current.phone}`)}><Phone className="size-4" /></LiquidButton>}
            {current.last_location && <LiquidButton size="icon" variant="ghost" aria-label="Open last location" onClick={() => window.open(`https://www.google.com/maps?q=${current.last_location!.lat},${current.last_location!.lng}`, '_blank', 'noopener')}><MapPin className="size-4" /></LiquidButton>}
            <LiquidButton size="icon" variant="ghost" aria-label="Open patient record" onClick={() => openPatient(current.id)}><User className="size-4" /></LiquidButton>
            <LiquidButton size="icon" variant="ghost" aria-label="Summarise with Guardian AI" onClick={() => openAssistant(`Summarise the support chat with ${current.name} and their current readings, and say what to do next.`)}><MessagesSquare className="size-4" /></LiquidButton>
            {me.role === 'admin' && <LiquidButton size="icon" variant="ghost" className="max-md:!hidden" aria-label="Clear chat history" onClick={() => { if (window.confirm(`Permanently delete the whole chat history with ${current.name}?`)) actions.clearChat(current.id) }}><Trash2 className="size-4" /></LiquidButton>}
            {current.needs_support && <LiquidButton size="sm" variant="accent" className="max-md:!w-full" onClick={() => actions.endSupport(current.id)}><Check className="size-3.5" />End support</LiquidButton>}
          </header>
          <div className="flex min-h-0 flex-1 flex-col gap-3 p-3 max-md:pb-[max(0.75rem,env(safe-area-inset-bottom))]">
            {current.camera_active && <div className="max-h-[40%] shrink-0 overflow-y-auto"><CameraViewer key={current.id} patientId={current.id} name={current.name} /></div>}
            <Chat key={current.id} patientId={current.id} patient={current} as="support" className="flex-1" />
          </div>
        </>)}
      </div>
    </div>
  )
}

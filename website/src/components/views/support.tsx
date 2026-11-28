'use client'

import { ArrowLeft, Check, MapPin, MessageSquare, Phone, Trash2, User } from 'lucide-react'
import { useState } from 'react'
import { CameraViewer } from '@/components/camera'
import { Chat } from '@/components/chat'
import { SearchField, ago } from '@/components/staff/parts'
import { useStaff } from '@/components/staff/shell'
import { Loading } from '@/components/ui/ecg-loader'
import { Avatar, Badge, Empty, Problem, Segment } from '@/components/ui/glass'
import LiquidButton from '@/components/ui/liquid-button'
import { cn } from '@/lib/cn'
import { actions, useInbox, usePatients } from '@/lib/data'
import { byOrder } from '@/lib/order'

export default function Support() {
  const { me, openPatient, openSearch } = useStaff()
  const { data: patients, error } = usePatients()
  const { data: inbox } = useInbox()
  const [tab, setTab] = useState<'open' | 'all'>('open')
  const [id, setId] = useState<string | null>(null)
  const current = patients?.find((p) => p.id === id)

  // "open" = asked for help or has a message nobody has read
  const isOpen = (p: { id: string; needs_support: boolean }) => p.needs_support || !!inbox?.get(p.id)?.unread
  const list = (patients ?? []).filter((p) => tab === 'all' || isOpen(p)).sort((a, b) =>
    Number(b.camera_active) - Number(a.camera_active) || Number(b.needs_support) - Number(a.needs_support)
    || (inbox?.get(b.id)?.at ?? '').localeCompare(inbox?.get(a.id)?.at ?? '')
    || byOrder('active', Date.now(), (p: typeof a) => p)(a, b))

  return (
    <div className="glass grid h-[calc(100svh-290px)] min-h-[520px] overflow-hidden lg:h-[calc(100svh-270px)] md:grid-cols-[320px_minmax(0,1fr)]">
      <div className={cn('flex min-h-0 flex-col border-black/10 md:border-r', current && 'hidden md:flex')}>
        <div className="space-y-3 border-b border-black/10 p-3">
          <Segment label="Conversations" value={tab} onChange={setTab} options={[{ id: 'open', label: 'Open', count: patients?.filter(isOpen).length }, { id: 'all', label: 'All patients' }]} />
          <SearchField placeholder="Find a patient" onOpen={() => openSearch(setId)} />
        </div>
        {error && <div className="p-3"><Problem message={error} /></div>}
        <ul className="min-h-0 flex-1 overflow-y-auto">
          {!patients ? <Loading /> : list.length === 0 ? <li><Empty icon={Check} title="Inbox clear" text="Nobody is waiting for a reply." /></li> : list.map((p) => {
            const last = inbox?.get(p.id)
            return (
              <li key={p.id}>
                <button type="button" aria-current={p.id === id} onClick={() => setId(p.id)} className={cn('flex w-full cursor-pointer items-center gap-3 border-b border-black/10 px-3 py-3 text-left transition-colors hover:bg-black/[0.05]', p.id === id && 'bg-beige/10')}>
                  <Avatar name={p.name} url={p.avatar_url} />
                  <span className="min-w-0 flex-1">
                    <span className="flex items-baseline gap-2"><b className="min-w-0 flex-1 truncate text-sm">{p.name}</b><span className="text-[10px] text-muted">{last ? ago(last.at) : ''}</span></span>
                    <span className="block truncate text-xs text-muted">{last?.body ?? 'No messages'}</span>
                    <span className="mt-1 flex gap-1.5">{p.camera_active && <Badge tone="red" live>Camera</Badge>}{p.needs_support && <Badge tone="red">Needs help</Badge>}{!!last?.unread && <Badge tone="beige">{last.unread} new</Badge>}</span>
                  </span>
                </button>
              </li>
            )
          })}
        </ul>
      </div>

      <div className={cn('flex min-h-0 flex-col', !current && 'hidden md:flex')}>
        {!current ? (
          <div className="grid flex-1 place-items-center"><Empty icon={MessageSquare} title="Guardian Support" text="Choose a patient to read their chat or answer a request." /></div>
        ) : (<>
          <header className="flex flex-wrap items-center gap-2 border-b border-black/10 p-3">
            <LiquidButton size="icon" variant="ghost" className="md:!hidden" aria-label="Back to list" onClick={() => setId(null)}><ArrowLeft className="size-5" /></LiquidButton>
            <Avatar name={current.name} url={current.avatar_url} />
            <div className="min-w-[120px] flex-1"><b className="block truncate">{current.name}</b><span className="text-xs text-muted">{current.phone ?? current.email}</span></div>
            {current.phone && <LiquidButton size="icon" variant="ghost" aria-label="Call" onClick={() => window.location.assign(`tel:${current.phone}`)}><Phone className="size-4" /></LiquidButton>}
            {current.last_location && <LiquidButton size="icon" variant="ghost" aria-label="Open last location" onClick={() => window.open(`https://www.google.com/maps?q=${current.last_location!.lat},${current.last_location!.lng}`, '_blank', 'noopener')}><MapPin className="size-4" /></LiquidButton>}
            <LiquidButton size="icon" variant="ghost" aria-label="Open patient record" onClick={() => openPatient(current.id)}><User className="size-4" /></LiquidButton>
            {me.role === 'admin' && <LiquidButton size="icon" variant="ghost" aria-label="Clear chat history" onClick={() => { if (window.confirm(`Permanently delete the whole chat history with ${current.name}?`)) actions.clearChat(current.id) }}><Trash2 className="size-4" /></LiquidButton>}
            {current.needs_support && <LiquidButton size="sm" variant="accent" onClick={() => actions.endSupport(current.id)}><Check className="size-3.5" />End support</LiquidButton>}
          </header>
          <div className="flex min-h-0 flex-1 flex-col gap-3 p-3">
            {current.camera_active && <div className="max-h-[46%] overflow-y-auto"><CameraViewer key={current.id} patientId={current.id} name={current.name} /></div>}
            <Chat key={current.id} patientId={current.id} as="support" className="flex-1" />
          </div>
        </>)}
      </div>
    </div>
  )
}

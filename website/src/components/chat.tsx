'use client'

// Support chat shared by the patient and care-team panels: messages appear at once, show whether they
// were seen, and the care team gets the patient's risk, ready replies and an AI draft to edit.
import { AnimatePresence, motion } from 'framer-motion'
import { Check, CheckCheck, Clock, ImagePlus, MapPin, MessageSquare, Phone, Plus, PenLine, RotateCw, Send, Siren, Square } from 'lucide-react'
import { Fragment, useEffect, useLayoutEffect, useRef, useState } from 'react'
import toast from 'react-hot-toast'
import ImageLightbox from '@/components/ImageLightbox'
import AIConversation from '@/components/smoothui/ai-conversation'
import { Empty, Problem, Segment } from '@/components/ui/glass'
import { Loading } from '@/components/ui/ecg-loader'
import LiquidButton from '@/components/ui/liquid-button'
import { askAI, reveal } from '@/lib/ai-client'
import { cn } from '@/lib/cn'
import { actions, useAlerts, useChat, type Message, type Patient } from '@/lib/data'
import { assess, suggestReplies, urgentWords } from '@/lib/triage'
import { feedState } from '@/lib/vitals'

const MAX_UPLOAD = 5 * 1024 * 1024
const MAX_TEXT = 4000
const clockTime = (s: string) => new Date(s).toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' })
const dayOf = (s: string) => {
  const d = new Date(s), today = new Date(), before = new Date(today.getTime() - 86_400_000)
  return d.toDateString() === today.toDateString() ? 'Today' : d.toDateString() === before.toDateString() ? 'Yesterday' : d.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })
}

/** Shrinks a photo to at most 800 px and returns it as a JPEG data URL. */
async function compress(file: File) {
  const bitmap = await createImageBitmap(file)
  const scale = Math.min(1, 800 / Math.max(bitmap.width, bitmap.height))
  const canvas = document.createElement('canvas')
  canvas.width = Math.round(bitmap.width * scale)
  canvas.height = Math.round(bitmap.height * scale)
  canvas.getContext('2d')!.drawImage(bitmap, 0, 0, canvas.width, canvas.height)
  return canvas.toDataURL('image/jpeg', 0.7)
}

/** A "resolved" system note closes a session; what follows is the next one. */
export function sessionsOf(messages: Message[]) {
  const sessions: Message[][] = [[]]
  for (const m of messages) {
    sessions[sessions.length - 1].push(m)
    if (m.sender === 'system' && /resolved/i.test(m.body)) sessions.push([])
  }
  return sessions
}

/** Older stored messages contain long dashes; they are shown as ordinary punctuation. */
const plain = (text: string) => text.replace(/\s*[—–]\s*/g, '. ')

/** A message on its way; `after` is the newest message id when it was sent. */
type Pending = { key: string; body: string; media?: string; after: number; failed?: boolean }

export function Chat({ patientId, as, patient, className }: { patientId: string; as: 'patient' | 'support'; patient?: Patient; className?: string }) {
  const { data: messages, error } = useChat(patientId)
  const { data: alerts } = useAlerts(patientId)
  const [draft, setDraft] = useState('')
  const [pending, setPending] = useState<Pending[]>([])
  const [zoom, setZoom] = useState<string | null>(null)
  const [picked, setPicked] = useState<number | null>(null)
  const [drafting, setDrafting] = useState<AbortController | null>(null)
  const file = useRef<HTMLInputElement>(null)
  const box = useRef<HTMLTextAreaElement>(null)
  const log = useRef<HTMLDivElement>(null)

  const sessions = sessionsOf(messages ?? [])
  const latest = sessions.length - 1
  const index = picked ?? latest
  const shown = sessions[index] ?? []
  const newest = messages?.at(-1)?.id ?? 0
  const opened = useRef<number | null>(null)
  if (messages && opened.current === null) opened.current = newest

  // a sent message leaves the waiting list once the database returns it
  const claimed = new Set<number>()
  const waiting = pending.filter((p) => {
    const hit = messages?.find((m) => !claimed.has(m.id) && m.id > p.after && m.sender === as && m.body === p.body)
    if (hit) claimed.add(hit.id)
    return !hit
  })

  // seen only when someone can actually see it
  const unread = (messages ?? []).filter((m) => !m.read && m.sender === (as === 'patient' ? 'support' : 'patient')).map((m) => m.id).join()
  useEffect(() => {
    const mark = () => { if (unread && !document.hidden) actions.markRead(unread.split(',').map(Number)) }
    mark()
    document.addEventListener('visibilitychange', mark)
    return () => document.removeEventListener('visibilitychange', mark)
  }, [unread])
  useEffect(() => () => drafting?.abort(), [drafting])

  // browsers without field-sizing grow the box by measuring it
  useLayoutEffect(() => {
    const el = box.current
    if (!el || CSS.supports('field-sizing', 'content')) return
    el.style.height = 'auto'
    el.style.height = `${Math.min(el.scrollHeight + 3, 144)}px`
  }, [draft])

  const lastFromPatient = [...shown].reverse().find((m) => m.sender === 'patient')
  const feed = patient && feedState(patient, patient.vitals)
  const risk = as === 'support' && patient
    ? assess({ vitals: feed === 'live' ? patient.vitals : null, low: patient.bpm_low, high: patient.bpm_high, alerts: alerts ?? [], needsSupport: patient.needs_support, cameraOn: patient.camera_active })
    : null
  // for the patient: what they are typing, or what they said in the last quarter hour
  const alarm = as === 'patient'
    ? urgentWords(draft) ?? (lastFromPatient && Date.now() - Date.parse(lastFromPatient.created_at) < 900_000 ? urgentWords(lastFromPatient.body) : null)
    : null
  const ideas = suggestReplies(as === 'patient' ? 'patient' : 'staff', { level: risk?.level ?? 'stable', reasons: risk?.reasons, lastMessage: as === 'patient' ? draft : lastFromPatient?.body })

  const send = async (body: string, media?: string, replaces?: string) => {
    const item: Pending = { key: crypto.randomUUID(), body, media, after: newest }
    setPending((list) => [...list.filter((p) => p.key !== replaces), item])
    setPicked(null)
    // sending shows your message even if you had scrolled up to read
    requestAnimationFrame(() => { const view = log.current?.parentElement; view?.scrollTo({ top: view.scrollHeight, behavior: 'smooth' }) })
    // writing again flags the patient so the team sees it in the open queue
    if (as === 'patient') await actions.updateMe({ needs_support: true })
    if (!(await actions.send(patientId, as, body, media))) setPending((list) => list.map((p) => (p.key === item.key ? { ...p, failed: true } : p)))
  }
  const submit = (e?: React.FormEvent) => {
    e?.preventDefault()
    const text = draft.trim()
    if (!text || drafting) return
    setDraft('')
    send(text)
  }
  const upload = async (f?: File | null) => {
    if (!f) return
    if (!f.type.startsWith('image/')) return toast.error('Only images can be shared')
    if (f.size > MAX_UPLOAD) return toast.error('Images must be under 5 MB')
    try {
      await send(as === 'patient' ? '🖼️ Image shared by patient' : '🖼️ Image shared by care team', await compress(f))
    } catch {
      toast.error('That image could not be read')
    }
  }
  const draftWithAI = async () => {
    const stop = new AbortController()
    const before = draft
    setDrafting(stop)
    let names: Record<string, string> = {}, text = ''
    try {
      await askAI({ area: window.location.pathname.startsWith('/doctor') ? 'doctor' : 'admin', draftFor: patientId }, (event) => {
        if (event.type === 'names') names = event.names
        if (event.type === 'text') setDraft(reveal((text += event.text), names).slice(0, MAX_TEXT))
        if (event.type === 'error') toast.error(event.message)
      }, stop.signal)
    } catch (e) {
      if (!stop.signal.aborted) toast.error((e as Error).message)
    }
    if (!text) setDraft(before)
    setDrafting(null)
    box.current?.focus()
  }
  const sos = async () => {
    if (!window.confirm('Send an emergency SOS to your care team now?')) return
    if (await actions.requestHelp('emergency_sos')) toast.success('Emergency SOS sent to your care team')
    else toast.error('SOS did not send. Call 112 now.', { duration: 8000 })
  }

  const rows = [...shown, ...(index === latest ? waiting : [])]

  return (
    <div className={cn('ai-scope flex min-h-0 flex-col', className)}>
      {sessions.length > 1 && (
        <div className="mb-3">
          <Segment label="Conversation" value={String(index)} onChange={(v) => setPicked(Number(v))}
            options={sessions.map((_, i) => ({ id: String(i), label: i === latest ? 'Current' : `Session ${i + 1}` })).slice(-5)} />
        </div>
      )}
      {error && <Problem message={error} />}
      {risk && risk.level !== 'stable' && risk.level !== 'unknown' && (
        <p className={cn('mb-2 rounded-2xl border px-3 py-2 text-xs', risk.level === 'watch' ? 'border-bronze/40 bg-beige/30 text-ink' : 'border-red/45 bg-red/10 text-blood')}>
          <b className="mr-1 uppercase">{risk.level}</b>{risk.reasons.join(' · ')}
        </p>
      )}

      <AIConversation className="well min-h-[220px] flex-1" contentKey={`${patientId}:${index}:${rows.length}`}>
        <div ref={log} role="log" aria-label="Messages" aria-live="polite" className="flex min-h-full flex-col gap-1 p-3">
          {!messages ? <Loading /> : rows.length === 0 ? (
            <div className="m-auto"><Empty icon={MessageSquare} title="No messages yet" text={as === 'patient' ? 'Write to your care team below.' : 'Start the conversation below.'} /></div>
          ) : rows.map((row, i) => {
            const waitingRow = 'key' in row ? row : null
            const m = waitingRow ? null : (row as Message)
            const prev = i ? rows[i - 1] : null
            const day = m && (!prev || !('created_at' in prev) || dayOf(prev.created_at) !== dayOf(m.created_at)) ? dayOf(m.created_at) : null
            const divider = day && <p className="my-2 text-center text-[10.5px] font-bold tracking-widest text-muted-foreground uppercase">{day}</p>
            if (m?.sender === 'system') {
              const map = m.body.match(/https:\/\/www\.google\.com\/maps\?q=[-\d.,]+/)?.[0]
              return (
                <Fragment key={m.id}>{divider}
                  <p className="mx-auto my-1 w-fit max-w-[92%] rounded-full bg-sand/60 px-3 py-1.5 text-center text-[11.5px] text-bronze">
                    {map ? <a href={map} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1.5 underline underline-offset-2"><MapPin className="size-3.5" />{plain(m.body.replace(/\s*(—|Map:)\s*https:.*$/, ''))}</a> : plain(m.body)}
                  </p>
                </Fragment>
              )
            }
            const mine = waitingRow ? true : m!.sender === as
            const next = rows[i + 1]
            // messages sent together share one time stamp
            const last = !next || !('sender' in next) || !m || next.sender !== m.sender || Date.parse(next.created_at) - Date.parse(m.created_at) > 300_000
            const first = !prev || !('sender' in prev) || !m || prev.sender !== m.sender || Boolean(day)
            const media = waitingRow ? waitingRow.media : m!.media_url
            const urgent = as === 'support' && m?.sender === 'patient' && urgentWords(m.body)
            return (
              <Fragment key={waitingRow ? waitingRow.key : m!.id}>{divider}
                <motion.div initial={!m || m.id > (opened.current ?? 0) ? { opacity: 0, y: 10, scale: 0.98 } : false} animate={{ opacity: waitingRow && !waitingRow.failed ? 0.75 : 1, y: 0, scale: 1 }} transition={{ duration: 0.22 }}
                  className={cn('flex flex-col', mine ? 'items-end' : 'items-start', first && 'mt-1.5')}>
                  {first && !mine && <span className="mb-0.5 px-1 text-[10.5px] font-semibold text-muted-foreground">{m!.sender === 'patient' ? (patient?.name ?? 'Patient') : m!.sender === 'ai' ? 'Assistant' : 'Care team'}</span>}
                  <div className={cn('max-w-[84%] rounded-2xl px-3.5 py-2 text-sm break-words [overflow-wrap:anywhere]', mine ? 'green-card' : 'bg-card shadow-[0_0_0_1px_rgba(23,18,13,0.08)]',
                    last && (mine ? 'rounded-br-md' : 'rounded-bl-md'), urgent && '!border-2 !border-red bg-red/10', waitingRow?.failed && '!bg-none !bg-red/15 !text-blood')}>
                    {media?.startsWith('data:image/') && (
                      <button type="button" onClick={() => setZoom(media)} className="mb-1.5 block cursor-zoom-in" aria-label="Open image">
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img src={media} alt="Shared in chat" className="max-h-52 rounded-xl" />
                      </button>
                    )}
                    <p className="whitespace-pre-wrap">{waitingRow ? waitingRow.body : m!.body}</p>
                  </div>
                  {waitingRow ? (waitingRow.failed ? (
                    <button type="button" className="mt-0.5 flex min-h-8 cursor-pointer items-center gap-1 px-1 text-[11px] font-bold text-red"
                      onClick={() => send(waitingRow.body, waitingRow.media, waitingRow.key)}><RotateCw className="size-3" />Not sent. Tap to retry</button>
                  ) : <span className="mt-0.5 flex items-center gap-1 px-1 text-[10.5px] text-muted-foreground"><Clock className="size-3" />Sending</span>
                  ) : last && (
                    <span className="mt-0.5 flex items-center gap-1 px-1 text-[10.5px] text-muted-foreground">
                      <time dateTime={m!.created_at}>{clockTime(m!.created_at)}</time>
                      {mine && (m!.read ? <><CheckCheck className="size-3.5 text-green" /><span>Seen</span></> : <><Check className="size-3.5" /><span>Sent</span></>)}
                    </span>
                  )}
                </motion.div>
              </Fragment>
            )
          })}
        </div>
      </AIConversation>

      <AnimatePresence>
        {alarm && (
          <motion.div role="alert" initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: 'auto' }} exit={{ opacity: 0, height: 0 }} className="overflow-hidden">
            <div className="red-card mt-2 flex flex-wrap items-center gap-2 rounded-2xl p-3">
              <p className="min-w-[12rem] flex-1 text-[13px] font-semibold">This sounds urgent. If you are in danger, do not wait for a reply.</p>
              <LiquidButton size="sm" variant="beige" onClick={sos}><Siren className="size-3.5" />Send SOS</LiquidButton>
              <LiquidButton size="sm" variant="outline" onClick={() => window.location.assign('tel:112')}><Phone className="size-3.5" />Call 112</LiquidButton>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {index !== latest ? (
        <p className="mt-3 text-center text-xs text-muted-foreground">This conversation is closed. Open “Current” to reply.</p>
      ) : (<>
        {(as === 'support' || !draft) && (
          <div className="no-scrollbar mt-2 flex items-center gap-1.5 overflow-x-auto py-0.5">
            {as === 'support' && (
              <button type="button" onClick={drafting ? () => drafting.abort() : draftWithAI}
                className="ink-card flex min-h-9 shrink-0 cursor-pointer items-center gap-1.5 rounded-full px-3.5 text-xs font-bold">
                {drafting ? <><Square className="size-3" />Stop</> : <><PenLine className="size-3.5 text-mint" />Draft a reply</>}
              </button>
            )}
            {!draft && !drafting && ideas.map((idea) => (
              <button key={idea} type="button" title={idea} onClick={() => { setDraft(idea); box.current?.focus() }}
                className="min-h-9 max-w-[16rem] shrink-0 cursor-pointer truncate rounded-full border border-border bg-card px-3.5 text-xs font-semibold text-ink transition-colors hover:border-green hover:bg-green/10">
                {idea}
              </button>
            ))}
          </div>
        )}
        <form onSubmit={submit} className="mt-2 flex items-end gap-2">
          <input ref={file} type="file" accept="image/*" hidden onChange={(e) => { upload(e.target.files?.[0]); e.target.value = '' }} />
          <LiquidButton variant="ghost" size="icon" aria-label="Share an image" onClick={() => file.current?.click()}><ImagePlus className="size-5" /></LiquidButton>
          {as === 'patient' && shown.length > 0 && (
            <LiquidButton variant="ghost" size="icon" aria-label="Start a new conversation" onClick={() => actions.send(patientId, 'system', 'Session resolved. The patient started a new chat.')}>
              <Plus className="size-5" />
            </LiquidButton>
          )}
          <textarea ref={box} rows={1} value={draft} maxLength={MAX_TEXT} readOnly={Boolean(drafting)} aria-label="Message" enterKeyHint="send"
            placeholder={drafting ? 'Writing a draft…' : 'Write a message…'} onChange={(e) => setDraft(e.target.value)}
            onPaste={(e) => { const image = [...e.clipboardData.files].find((f) => f.type.startsWith('image/')); if (image) { e.preventDefault(); upload(image) } }}
            onKeyDown={(e) => {
              // on phones Enter starts a new line; the Enter that confirms an input-method word never sends
              if (e.key !== 'Enter' || e.shiftKey || e.nativeEvent.isComposing || e.keyCode === 229 || matchMedia('(pointer: coarse)').matches) return
              e.preventDefault()
              submit()
            }}
            className="field max-h-36 min-h-11 min-w-0 flex-1 resize-none !text-base [field-sizing:content] sm:!text-sm" />
          <LiquidButton type="submit" variant="solid" size="icon" aria-label="Send" disabled={!draft.trim() || Boolean(drafting)}><Send className="size-4" /></LiquidButton>
        </form>
        {draft.length > MAX_TEXT * 0.9 && <p className="mt-1 text-right font-mono text-[10.5px] text-muted-foreground">{draft.length}/{MAX_TEXT}</p>}
      </>)}
      {zoom && <ImageLightbox src={zoom} onClose={() => setZoom(null)} />}
    </div>
  )
}

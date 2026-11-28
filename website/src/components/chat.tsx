'use client'

// Support chat shared by the patient and care-team panels.
import { motion } from 'framer-motion'
import { ImagePlus, MapPin, MessageSquare, Plus, Send } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import toast from 'react-hot-toast'
import ImageLightbox from '@/components/ImageLightbox'
import { Empty, Problem, Segment } from '@/components/ui/glass'
import { Loading } from '@/components/ui/ecg-loader'
import LiquidButton from '@/components/ui/liquid-button'
import { cn } from '@/lib/cn'
import { actions, useChat, type Message } from '@/lib/data'

const MAX_UPLOAD = 5 * 1024 * 1024
const time = (s: string) => new Date(s).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })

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

export function Chat({ patientId, as, className }: { patientId: string; as: 'patient' | 'support'; className?: string }) {
  const { data: messages, error } = useChat(patientId)
  const [draft, setDraft] = useState('')
  const [busy, setBusy] = useState(false)
  const [zoom, setZoom] = useState<string | null>(null)
  const [picked, setPicked] = useState<number | null>(null)
  const list = useRef<HTMLDivElement>(null)
  const file = useRef<HTMLInputElement>(null)

  const sessions = sessionsOf(messages ?? [])
  const latest = sessions.length - 1
  const index = picked ?? latest
  const shown = sessions[index] ?? []
  useEffect(() => { list.current?.scrollTo({ top: list.current.scrollHeight, behavior: 'smooth' }) }, [shown.length, patientId, index])
  const unread = (messages ?? []).filter((m) => !m.read && m.sender === (as === 'patient' ? 'support' : 'patient')).map((m) => m.id).join()
  useEffect(() => { if (unread) actions.markRead(unread.split(',').map(Number)) }, [unread])

  const send = async (body: string, media?: string) => {
    setBusy(true)
    // writing again flags the patient so the team sees it in the open queue
    if (as === 'patient') await actions.updateMe({ needs_support: true })
    const ok = await actions.send(patientId, as, body, media)
    setBusy(false)
    if (ok) setPicked(null)
    return ok
  }
  const submit = async (e: React.FormEvent) => {
    e.preventDefault()
    const text = draft.trim()
    if (!text || busy) return
    setDraft('')
    if (!(await send(text))) setDraft(text)
  }
  const upload = async (f?: File) => {
    if (!f) return
    if (!f.type.startsWith('image/')) return toast.error('Only images can be shared')
    if (f.size > MAX_UPLOAD) return toast.error('Images must be under 5 MB')
    try {
      await send(as === 'patient' ? '🖼️ Image shared by patient' : '🖼️ Image shared by care team', await compress(f))
    } catch {
      toast.error('That image could not be read')
    }
  }

  return (
    <div className={cn('flex min-h-0 flex-col', className)}>
      {sessions.length > 1 && (
        <div className="mb-3">
          <Segment label="Conversation" value={String(index)} onChange={(v) => setPicked(Number(v))}
            options={sessions.map((_, i) => ({ id: String(i), label: i === latest ? 'Current' : `Session ${i + 1}` })).slice(-5)} />
        </div>
      )}
      {error && <Problem message={error} />}
      <div ref={list} className="well min-h-[240px] flex-1 space-y-2.5 overflow-y-auto p-3" aria-live="polite">
        {!messages ? <Loading /> : shown.length === 0 ? (
          <Empty icon={MessageSquare} title="No messages yet" text={as === 'patient' ? 'Write to your care team below.' : 'Start the conversation below.'} />
        ) : shown.map((m) => {
          const mine = m.sender === as
          const map = m.body.match(/https:\/\/www\.google\.com\/maps\?q=[-\d.,]+/)?.[0]
          if (m.sender === 'system') {
            return (
              <p key={m.id} className="mx-auto w-fit max-w-[92%] rounded-full bg-sand/50 px-3 py-1.5 text-center text-[11.5px] text-bronze">
                {map ? <a href={map} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1.5 underline underline-offset-2"><MapPin className="size-3.5" />{plain(m.body.replace(/\s*(—|Map:)\s*https:.*$/, ''))}</a> : plain(m.body)}
              </p>
            )
          }
          return (
            <motion.div key={m.id} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} className={cn('flex', mine ? 'justify-end' : 'justify-start')}>
              <div className={cn('max-w-[82%] rounded-2xl px-3.5 py-2 text-sm break-words', mine ? 'green-card rounded-br-md' : 'rounded-bl-md bg-sand/50')}>
                {m.media_url?.startsWith('data:image/') && (
                  <button type="button" onClick={() => setZoom(m.media_url)} className="mb-1.5 block cursor-zoom-in" aria-label="Open image">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={m.media_url} alt="Shared in chat" className="max-h-52 rounded-xl" />
                  </button>
                )}
                <p className="whitespace-pre-wrap">{m.body}</p>
                <p className={cn('mt-1 text-[10px]', mine ? 'text-card/70' : 'text-muted')}>{time(m.created_at)}</p>
              </div>
            </motion.div>
          )
        })}
      </div>
      {index !== latest ? (
        <p className="mt-3 text-center text-xs text-muted">This conversation is closed. Open “Current” to reply.</p>
      ) : (
        <form onSubmit={submit} className="mt-3 flex items-center gap-2">
          <input ref={file} type="file" accept="image/*" hidden onChange={(e) => { upload(e.target.files?.[0]); e.target.value = '' }} />
          <LiquidButton variant="ghost" size="icon" aria-label="Share an image" onClick={() => file.current?.click()}><ImagePlus className="size-5" /></LiquidButton>
          {as === 'patient' && shown.length > 0 && (
            <LiquidButton variant="ghost" size="icon" aria-label="Start a new conversation" onClick={() => actions.send(patientId, 'system', 'Session resolved. The patient started a new chat.')}>
              <Plus className="size-5" />
            </LiquidButton>
          )}
          <input className="field" value={draft} onChange={(e) => setDraft(e.target.value)} maxLength={4000} placeholder="Write a message…" aria-label="Message" />
          <LiquidButton type="submit" variant="solid" size="icon" aria-label="Send" disabled={!draft.trim() || busy}><Send className="size-4" /></LiquidButton>
        </form>
      )}
      {zoom && <ImageLightbox src={zoom} onClose={() => setZoom(null)} />}
    </div>
  )
}

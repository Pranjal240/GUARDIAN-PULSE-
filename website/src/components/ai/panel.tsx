'use client'

// Guardian AI panel, built from the SmoothUI AI components: it shows what it is reading, streams the
// answer with its sources, and asks before anything is changed or sent.
import { AnimatePresence, motion } from 'framer-motion'
import { RotateCcw, ShieldCheck, X } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import AIApproval from '@/components/smoothui/ai-approval'
import AIConversation from '@/components/smoothui/ai-conversation'
import { useSimulatedAmplitude, type AIState } from '@/components/smoothui/ai-core'
import AILoader from '@/components/smoothui/ai-loader'
import AIMessage from '@/components/smoothui/ai-message'
import AIPromptInput from '@/components/smoothui/ai-prompt-input'
import AIReasoning from '@/components/smoothui/ai-reasoning'
import AISources from '@/components/smoothui/ai-sources'
import AISuggestions from '@/components/smoothui/ai-suggestions'
import AIToolCall from '@/components/smoothui/ai-tool-call'
import SiriOrb from '@/components/smoothui/siri-orb'
import Answer from '@/components/ai/answer'
import { askAI, reveal, type AIEvent } from '@/lib/ai-client'
import type { Proposal } from '@/lib/ai-tools'
import { actions, type Patient } from '@/lib/data'
import type { Area } from '@/lib/roles'

type Tool = Extract<AIEvent, { type: 'tool' }>
interface Turn {
  id: string; role: 'user' | 'assistant'; text: string; at: string
  state: AIState; thoughts: string; tools: Tool[]; approvals: { id: string; proposal: Proposal }[]; error?: string; seconds?: number
}

const STARTERS: Record<Area, string[]> = {
  admin: ['Who needs attention right now?', 'Summarise today’s alerts', 'Which monitors are off?', 'Are access requests waiting?'],
  doctor: ['Which of my patients need attention?', 'Summarise today’s alerts', 'Who has asked for support?'],
  patient: ['How is my heart today?', 'Explain my latest readings', 'Which medicines are still due today?', 'How do I get help quickly?'],
}
const FOLLOW_UPS: Record<Area, string[]> = {
  admin: ['Show the heart trend of the most urgent one', 'Draft a message to them', 'What should I check next?'],
  doctor: ['Show the heart trend of the most urgent one', 'Draft a message to them', 'What should I check next?'],
  patient: ['What do these numbers mean?', 'How has my heart been this week?', 'Send a message to my care team'],
}
const LOOKUP: Record<string, string> = {
  list_patients: 'Patient list', system_overview: 'System overview', get_patient: 'Patient record', heart_history: 'Heart history',
  list_alerts: 'Alerts', read_chat: 'Support chat', propose_action: 'Preparing an action',
}
/** The page that shows the records a look-up read. */
const pageFor = (area: Area, title: string) => {
  if (area === 'patient') return '/patient'
  const base = area === 'admin' ? '/dashboard' : '/doctor'
  return base + (/heart/i.test(title) ? '/ecg' : /alert/i.test(title) ? '/alerts' : /chat/i.test(title) ? '/support' : /record|patient/i.test(title) ? '/patients' : '')
}
const COLORS = { bg: 'oklch(94% 0.025 85)', c1: '#17613c', c2: '#5fd697', c3: '#bf2e28', c4: '#d9a85a' }
/** Long chips wrap instead of widening the panel. */
const CHIPS = 'w-full [&_ul]:max-w-full [&_li]:min-w-0 [&_li]:max-w-full [&_button]:!whitespace-normal [&_button]:text-left'
const now = () => new Date().toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' })

function Orb({ state, size }: { state: AIState; size: string }) {
  const amplitude = useSimulatedAmplitude(state)
  return <SiriOrb amplitude={amplitude} colors={COLORS} size={size} state={state} />
}

/** A still dot for earlier answers: only the live one keeps moving, so long chats stay smooth. */
const Dot = () => <span aria-hidden="true" className="block size-[26px] rounded-full bg-[conic-gradient(from_210deg,#17613c,#5fd697,#d9c19a,#bf2e28,#17613c)]" />

function question(p: Proposal, own: boolean) {
  const who = p.patientName
  switch (p.action) {
    case 'resolve_alert': return `Mark the alert for ${who} as safe?`
    case 'end_support': return `Close the support request of ${who}?`
    case 'set_monitor': return `Turn monitoring ${p.on ? 'on' : 'off'} for ${who}?`
    case 'send_message': return own ? 'Send this to your care team?' : `Send this message to ${who}?`
    case 'add_note': return `Save this note for ${who}?`
    case 'request_support': return 'Ask your care team for support?'
    case 'emergency_sos': return 'Send an emergency SOS now?'
  }
}

export default function Panel({ area, me, open, asked, onClose }: { area: Area; me: Patient; open: boolean; asked?: { text: string; n: number }; onClose: () => void }) {
  const [turns, setTurns] = useState<Turn[]>([])
  const [names, setNames] = useState<Record<string, string>>({})
  const [draft, setDraft] = useState('')
  const [outcome, setOutcome] = useState<Record<string, string>>({})
  const stop = useRef<AbortController | null>(null)
  const sheet = useRef<HTMLDivElement>(null)

  const last = turns.at(-1)
  const busy = last?.role === 'assistant' && (last.state === 'thinking' || last.state === 'streaming')
  const mood: AIState = busy ? last.state : draft ? 'listening' : last?.state === 'error' ? 'error' : 'idle'

  const patch = (id: string, change: (t: Turn) => Partial<Turn>) => setTurns((list) => list.map((t) => (t.id === id ? { ...t, ...change(t) } : t)))

  const ask = async (text: string, before: Turn[] = turns) => {
    const clean = text.trim().slice(0, 2000)
    if (!clean || stop.current) return
    const blank = { thoughts: '', tools: [], approvals: [], at: now() }
    const mine: Turn = { ...blank, id: crypto.randomUUID(), role: 'user', text: clean, state: 'done' }
    const reply: Turn = { ...blank, id: crypto.randomUUID(), role: 'assistant', text: '', state: 'thinking' }
    setTurns([...before, mine, reply])
    setDraft('')
    const control = (stop.current = new AbortController())
    const started = Date.now()
    let known = names
    const history = [...before, mine].filter((t) => t.text).slice(-12).map((t) => ({ role: t.role, text: reveal(t.text, known).slice(0, 6000) }))
    try {
      await askAI({ area, messages: history }, (e) => {
        if (e.type === 'names') setNames((n) => (known = { ...n, ...e.names }))
        if (e.type === 'thought') patch(reply.id, (t) => ({ thoughts: t.thoughts + e.text }))
        if (e.type === 'text') patch(reply.id, (t) => ({ text: t.text + e.text, state: 'streaming', seconds: t.seconds ?? (Date.now() - started) / 1000 }))
        if (e.type === 'tool') patch(reply.id, (t) => ({ tools: t.tools.some((x) => x.id === e.id) ? t.tools.map((x) => (x.id === e.id ? { ...x, ...e, args: e.args ?? x.args } : x)) : [...t.tools, e] }))
        if (e.type === 'approval') patch(reply.id, (t) => ({ approvals: [...t.approvals, { id: reply.id + e.id, proposal: e.proposal }] }))
        if (e.type === 'error') patch(reply.id, () => ({ state: 'error', error: e.message }))
        if (e.type === 'done') patch(reply.id, () => ({ state: 'done' }))
      }, control.signal)
    } catch (e) {
      patch(reply.id, () => (control.signal.aborted ? { state: 'done' } : { state: 'error', error: (e as Error).message }))
    }
    if (stop.current === control) stop.current = null
  }

  // a question passed in from elsewhere in the panel
  useEffect(() => { if (asked) ask(asked.text) }, [asked?.n]) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => () => stop.current?.abort(), [])
  useEffect(() => {
    if (!open) return
    const escape = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose() }
    window.addEventListener('keydown', escape)
    // not on phones, where focusing would throw the keyboard over the suggestions
    const t = setTimeout(() => { if (matchMedia('(pointer: fine)').matches) sheet.current?.querySelector('textarea')?.focus() }, 250)
    return () => { window.removeEventListener('keydown', escape); clearTimeout(t) }
  }, [open, onClose])

  const decide = async (id: string, p: Proposal, yes: boolean) => {
    if (!yes) return setOutcome((o) => ({ ...o, [id]: 'Not done.' }))
    const from = area === 'patient' ? 'patient' : 'support'
    const run: Record<Proposal['action'], () => Promise<boolean>> = {
      resolve_alert: () => actions.resolveAlert(p.alertId!),
      end_support: () => actions.endSupport(p.patientId),
      set_monitor: () => actions.setMonitor(p.patientId, Boolean(p.on), p.patientName),
      send_message: async () => { if (from === 'patient') await actions.updateMe({ needs_support: true }); return actions.send(p.patientId, from, p.message!) },
      add_note: () => actions.addNote(p.patientId, p.message!, me.name),
      request_support: () => actions.requestHelp('support_request'),
      emergency_sos: () => actions.requestHelp('emergency_sos'),
    }
    const ok = await run[p.action]()
    setOutcome((o) => ({ ...o, [id]: ok ? 'Done.' : p.action === 'emergency_sos' ? 'It did not send. Call 112 now.' : 'It did not work. Try it from the panel.' }))
  }

  const reset = () => { stop.current?.abort(); stop.current = null; setTurns([]); setOutcome({}) }

  return (
    <AnimatePresence>
      {open && (
        <motion.div ref={sheet} role="dialog" aria-label="Guardian AI" initial={{ opacity: 0, x: 40 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: 40 }} transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
          className="ai-scope fixed inset-0 z-[70] flex h-dvh flex-col overflow-hidden bg-card sm:inset-y-3 sm:right-3 sm:left-auto sm:h-auto sm:w-[440px] sm:rounded-[28px] sm:border sm:border-white/70 sm:shadow-[0_40px_90px_-30px_rgba(20,12,5,0.65)]">
          <header className="flex items-center gap-3 border-b border-border px-4 pt-[max(0.75rem,env(safe-area-inset-top))] pb-3">
            <Orb state={mood} size="40px" />
            <div className="min-w-0 flex-1">
              <h2 className="truncate text-base font-extrabold">Guardian AI</h2>
              <p className="truncate text-xs text-muted-foreground" aria-live="polite">{busy ? (last.tools.find((t) => t.status === 'running') ? 'Reading your records…' : 'Working on it…') : area === 'patient' ? 'Knows your records' : 'Knows the records you can open'}</p>
            </div>
            <button type="button" aria-label="New conversation" onClick={reset} disabled={!turns.length} className="grid size-11 cursor-pointer place-items-center rounded-full hover:bg-sand/60 disabled:opacity-40"><RotateCcw className="size-[18px]" /></button>
            <button type="button" aria-label="Close Guardian AI" onClick={onClose} className="grid size-11 cursor-pointer place-items-center rounded-full hover:bg-sand/60"><X className="size-5" /></button>
          </header>

          <AIConversation className="min-h-0 flex-1" contentKey={`${turns.length}:${last?.text.length}:${last?.tools.length}:${last?.approvals.length}:${last?.thoughts.length}`}>
            <div className="flex min-h-full flex-col gap-5 p-4" aria-live="polite">
              {!turns.length ? (
                <div className="m-auto flex flex-col items-center gap-4 py-4 text-center">
                  <Orb state={mood} size="120px" />
                  <div>
                    <h3 className="text-xl font-extrabold">Hello, {me.name.split(' ')[0]}</h3>
                    <p className="mx-auto mt-1 max-w-[18rem] text-sm text-muted-foreground">{area === 'patient' ? 'Ask about your heart, readings, medicines or help.' : 'Ask about patients, alerts, trends or have a message drafted.'}</p>
                  </div>
                  <AISuggestions className={`${CHIPS} justify-center`} label="Start with" onSelect={(s) => ask(s.label)} suggestions={STARTERS[area].map((label) => ({ id: label, label }))} />
                </div>
              ) : turns.map((t, i) => t.role === 'user' ? (
                <AIMessage key={t.id} from="user" timestamp={t.at}><span className="whitespace-pre-wrap">{t.text}</span></AIMessage>
              ) : (
                <AIMessage key={t.id} from="assistant" className="[&>div:last-child]:flex-1 [&>div:last-child>div:first-of-type]:!w-full [&>div:last-child>div:first-of-type]:min-w-0" avatar={i === turns.length - 1 && busy ? <Orb size="26px" state={t.state} /> : <Dot />} timestamp={t.at} bubble={false}
                  copyText={t.state === 'done' && t.text ? reveal(t.text, names) : undefined}
                  onRetry={i === turns.length - 1 && !busy ? () => ask(turns[i - 1].text, turns.slice(0, i - 1)) : undefined}>
                  <div className="flex w-full min-w-0 flex-col gap-3 [overflow-wrap:anywhere]">
                    {t.thoughts && <AIReasoning isStreaming={t.state === 'thinking'} duration={t.seconds}><span className="whitespace-pre-wrap">{reveal(t.thoughts, names)}</span></AIReasoning>}
                    {t.tools.map((tool) => (
                      <AIToolCall key={tool.id} name={LOOKUP[tool.name] ?? tool.name} status={tool.status} summary={tool.summary && reveal(tool.summary, names)}
                        args={tool.args && Object.keys(tool.args).length ? <code className="break-all">{reveal(JSON.stringify(tool.args), names)}</code> : undefined}
                        result={tool.source ? <span>{reveal(tool.source.title, names)}</span> : undefined} />
                    ))}
                    {t.state === 'thinking' && !t.tools.some((x) => x.status === 'running') && <AILoader label="Thinking" showElapsed variant="dots" />}
                    {t.text && (
                      <Answer streaming={t.state === 'streaming'} text={reveal(t.text, names)}
                        sources={Object.fromEntries(t.tools.flatMap((x) => (x.source ? [[x.source.n, reveal(x.source.title, names)]] : [])))} />
                    )}
                    {t.approvals.map(({ id, proposal }) => (
                      <div key={id}>
                        <AIApproval question={question(proposal, area === 'patient')} onDecide={(o) => decide(id, proposal, o.id === 'yes')}
                          options={[{ id: 'yes', label: 'Approve', detail: 'happens now', destructive: proposal.action === 'emergency_sos' }, { id: 'no', label: 'Not now' }]}>
                          {proposal.message && <p className="mb-1 rounded-lg bg-muted p-2 text-sm whitespace-pre-wrap text-foreground">{proposal.message}</p>}
                          {proposal.reason}
                        </AIApproval>
                        {outcome[id] && <p role="status" className="mt-1 px-1 text-xs font-semibold">{outcome[id]}</p>}
                      </div>
                    ))}
                    {t.state === 'done' && t.tools.some((x) => x.source && x.name !== 'propose_action') && (
                      <AISources label="Records used" sources={t.tools.flatMap((x) => (x.source && x.name !== 'propose_action' ? [{ id: x.id, title: reveal(x.source.title, names), url: pageFor(area, x.source.title), favicon: <ShieldCheck className="size-3.5" /> }] : []))} />
                    )}
                    {t.error && <p role="alert" className="rounded-xl border border-red/40 bg-red/10 px-3 py-2 text-sm text-blood">{t.error}</p>}
                  </div>
                </AIMessage>
              ))}
              {!busy && last?.role === 'assistant' && last.state === 'done' && (
                <AISuggestions className={CHIPS} label="Follow-ups" onSelect={(s) => ask(s.label)} suggestions={FOLLOW_UPS[area].map((label) => ({ id: label, label }))} />
              )}
            </div>
          </AIConversation>

          <footer className="border-t border-border p-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
            <AIPromptInput aria-label="Question for Guardian AI" maxLength={2000} placeholder={area === 'patient' ? 'Ask about your health…' : 'Ask about your patients…'}
              state={busy ? 'streaming' : mood} value={draft} onValueChange={setDraft} onSubmit={(v) => ask(v)}
              onStop={() => { stop.current?.abort(); stop.current = null }} className="[&_textarea]:!text-base sm:[&_textarea]:!text-sm" />
            <p className="mt-2 text-center text-[10.5px] leading-snug text-muted-foreground">Names and contact details are hidden from the AI service. It can be wrong and is not a diagnosis. Emergency: call 112.</p>
          </footer>
        </motion.div>
      )}
    </AnimatePresence>
  )
}

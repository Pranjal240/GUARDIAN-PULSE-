// Browser side of Guardian AI: sends a question and reads the answer as it streams in.
import type { Proposal } from './ai-tools'

export type AIEvent =
  | { type: 'names'; names: Record<string, string> }
  | { type: 'thought' | 'text'; text: string }
  | { type: 'tool'; id: string; name: string; status: 'running' | 'success' | 'error'; args?: Record<string, unknown>; summary?: string; source?: { n: number; title: string } }
  | { type: 'approval'; id: string; proposal: Proposal }
  | { type: 'done' }
  | { type: 'error'; message: string }

export type AIRequest = { area: 'admin' | 'doctor' | 'patient' } & ({ messages: { role: 'user' | 'assistant'; text: string }[] } | { draftFor: string })

export async function askAI(body: AIRequest, onEvent: (e: AIEvent) => void, signal?: AbortSignal) {
  const res = await fetch('/api/ai/chat', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body), signal })
  if (!res.ok || !res.body) throw new Error((await res.json().catch(() => null))?.error ?? 'The assistant could not be reached')
  const reader = res.body.pipeThrough(new TextDecoderStream()).getReader()
  let buffer = '', finished = false
  for (;;) {
    const { value, done } = await reader.read()
    buffer += value ?? ''
    const lines = buffer.split('\n')
    buffer = done ? '' : lines.pop()!
    for (const line of lines) {
      if (!line.trim()) continue
      const event = JSON.parse(line) as AIEvent
      finished ||= event.type === 'done' || event.type === 'error'
      onEvent(event)
    }
    if (done) break
  }
  if (!finished) throw new Error('The answer was cut off. Try again.')
}

/** Puts names back where the server used codes, and drops stray formatting marks. */
export const reveal = (text: string, names: Record<string, string>) => text
  .replace(/\b(?:PT|DR|AD)-[0-9A-Z]{4,6}\b/gi, (c) => names[c.toUpperCase()] ?? c)
  .replace(/\*\*(.+?)\*\*/g, '$1').replace(/^#{1,4}\s+/gm, '').replace(/^\s*[*-]\s+/gm, '• ')

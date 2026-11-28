// Talks to Google's Gemini API: streams the answer and runs the look-ups it asks for.
// Server only: the key travels in a header and never reaches the browser.

/** Tried in order; the next is used when one is busy or slow to start. */
export const MODELS = ['gemini-3.5-flash-lite', 'gemini-3.5-flash']
const ROUNDS = 6

export interface Part {
  text?: string
  thought?: boolean
  thoughtSignature?: string
  functionCall?: { id?: string; name: string; args?: Record<string, unknown> }
  functionResponse?: { id?: string; name: string; response: Record<string, unknown> }
}
export interface Content { role: 'user' | 'model'; parts: Part[] }

export interface Agent {
  key: string
  system: string
  contents: Content[]
  declarations: object[]
  execute: (id: string, name: string, args: Record<string, unknown>) => Promise<Record<string, unknown>>
  emit: (event: { type: 'text' | 'thought'; text: string }) => void
  signal?: AbortSignal
  fetcher?: typeof fetch
}

/** One model turn: emits text as it arrives and returns every part, which must be sent back untouched. */
async function turn(a: Agent, contents: Content[]): Promise<Part[]> {
  const body = JSON.stringify({
    systemInstruction: { parts: [{ text: a.system }] },
    contents,
    ...(a.declarations.length ? { tools: [{ functionDeclarations: a.declarations }] } : {}),
    generationConfig: { temperature: 0.3, maxOutputTokens: 4096, thinkingConfig: { includeThoughts: true } },
  })
  for (const model of MODELS) {
    // a stalled connection must not hold the request open: allow 25 s to start and 30 s between pieces
    const stall = new AbortController()
    let timer = setTimeout(() => stall.abort(), 25_000)
    const signal = a.signal ? AbortSignal.any([a.signal, stall.signal]) : stall.signal
    const parts: Part[] = []
    try {
      const res = await (a.fetcher ?? fetch)(`https://generativelanguage.googleapis.com/v1beta/models/${model}:streamGenerateContent?alt=sse`,
        { method: 'POST', headers: { 'x-goog-api-key': a.key, 'Content-Type': 'application/json' }, body, signal })
      if (res.status === 401 || res.status === 403) throw new Fatal('The AI service rejected the key.')
      if (res.status === 429 || res.status === 404 || res.status >= 500) continue
      if (!res.ok || !res.body) throw new Fatal(`The AI service could not answer (${res.status}).`)

      const reader = res.body.pipeThrough(new TextDecoderStream()).getReader()
      let buffer = ''
      for (;;) {
        const { value, done } = await reader.read()
        clearTimeout(timer)
        timer = setTimeout(() => stall.abort(), 30_000)
        buffer += value ?? ''
        const lines = buffer.split('\n')
        buffer = done ? '' : lines.pop()!
        for (const line of lines) {
          if (!line.startsWith('data:')) continue
          const chunk = JSON.parse(line.slice(5))
          if (chunk.promptFeedback?.blockReason) throw new Fatal('The AI service declined to answer that.')
          for (const part of (chunk.candidates?.[0]?.content?.parts ?? []) as Part[]) {
            parts.push(part)
            if (part.text) a.emit({ type: part.thought ? 'thought' : 'text', text: part.text })
          }
        }
        if (done) return parts
      }
    } catch (e) {
      // once words are on screen, starting again on another model would repeat them
      if (e instanceof Fatal || a.signal?.aborted || parts.length) throw e
    } finally {
      clearTimeout(timer)
    }
  }
  throw new Error('The AI service is busy. Try again in a minute.')
}
class Fatal extends Error {}

export async function runAgent(a: Agent) {
  const contents = [...a.contents]
  for (let round = 0; round < ROUNDS; round++) {
    const parts = await turn(a, contents)
    const calls = parts.flatMap((p) => (p.functionCall ? [p.functionCall] : []))
    if (!calls.length) return
    const responses: Part[] = []
    for (const [i, c] of calls.entries()) {
      const response = await a.execute(c.id ?? `${round}-${i}`, c.name, c.args ?? {}).catch((e: Error) => ({ error: e.message }))
      responses.push({ functionResponse: { id: c.id, name: c.name, response } })
    }
    contents.push({ role: 'model', parts }, { role: 'user', parts: responses })
  }
  a.emit({ type: 'text', text: 'I stopped after several look-ups. Ask about one patient or one thing at a time.' })
}

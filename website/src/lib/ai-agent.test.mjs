import test from 'node:test'
import assert from 'node:assert/strict'
import { MODELS, runAgent } from './ai-agent.ts'

const sse = (...events) => events.map((parts) => `data: ${JSON.stringify({ candidates: [{ content: { parts }, finishReason: 'STOP' }] })}\r\n\r\n`).join('')
// delivered in awkward pieces, as a network would
const reply = (text, status = 200) => new Response(new ReadableStream({
  start(c) { const bytes = new TextEncoder().encode(text); for (let i = 0; i < bytes.length; i += 7) c.enqueue(bytes.slice(i, i + 7)); c.close() },
}), { status })

function fake(...replies) {
  const calls = []
  return { calls, fetcher: async (url, init) => { calls.push({ url: String(url), body: JSON.parse(init.body), headers: init.headers }); const next = replies.shift(); return typeof next === 'function' ? next() : next } }
}
const run = (fetcher, over = {}) => {
  const events = []
  const done = runAgent({ key: 'k', system: 's', contents: [{ role: 'user', parts: [{ text: 'q' }] }], declarations: [{ name: 'look' }], execute: async () => ({ ok: 1 }), emit: (e) => events.push(e), fetcher, ...over })
  return { events, done }
}

test('streams thoughts and text, runs the look-up, and sends its result back unchanged', async () => {
  const call = { functionCall: { id: 'c1', name: 'look', args: { a: 1 } }, thoughtSignature: 'sig' }
  const f = fake(reply(sse([{ text: 'Thinking it over', thought: true }], [call])), reply(sse([{ text: 'All ' }], [{ text: 'good — ₹ [1]' }])))
  const seen = []
  const { events, done } = run(f.fetcher, { execute: async (id, name, args) => { seen.push([id, name, args]); return { source: 1 } } })
  await done
  assert.deepEqual(events, [{ type: 'thought', text: 'Thinking it over' }, { type: 'text', text: 'All ' }, { type: 'text', text: 'good — ₹ [1]' }])
  assert.deepEqual(seen, [['c1', 'look', { a: 1 }]])
  const second = f.calls[1].body.contents
  assert.deepEqual(second.at(-2), { role: 'model', parts: [{ text: 'Thinking it over', thought: true }, call] })
  assert.deepEqual(second.at(-1).parts[0].functionResponse, { id: 'c1', name: 'look', response: { source: 1 } })
  assert.equal(f.calls[0].headers['x-goog-api-key'], 'k')
  assert.doesNotMatch(f.calls[0].url, /key=/)
})

test('a busy model hands over to the next one', async () => {
  const f = fake(reply('busy', 503), reply(sse([{ text: 'hi' }])))
  const { events, done } = run(f.fetcher)
  await done
  assert.equal(events[0].text, 'hi')
  assert.ok(f.calls[0].url.includes(MODELS[0]) && f.calls[1].url.includes(MODELS[1]))
})

test('a rejected key or every model failing is reported, not retried for ever', async () => {
  await assert.rejects(run(fake(reply('no', 403)).fetcher).done, /key/i)
  await assert.rejects(run(fake(reply('a', 503), reply('b', 429)).fetcher).done, /busy/i)
  const loop = () => reply(sse([{ functionCall: { id: 'x', name: 'look', args: {} } }]))
  const f = fake(loop, loop, loop, loop, loop, loop, loop, loop)
  const { events, done } = run(f.fetcher)
  await done
  assert.equal(f.calls.length, 6)
  assert.match(events.at(-1).text, /stopped/i)
})

test('a failing look-up is told to the model instead of ending the answer', async () => {
  const f = fake(reply(sse([{ functionCall: { id: 'c', name: 'look', args: {} } }])), reply(sse([{ text: 'sorry' }])))
  const { done } = run(f.fetcher, { execute: async () => { throw new Error('No patient with that code') } })
  await done
  assert.deepEqual(f.calls[1].body.contents.at(-1).parts[0].functionResponse.response, { error: 'No patient with that code' })
})

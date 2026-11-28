import test, { mock } from 'node:test'
import assert from 'node:assert/strict'
import { atMostEvery, fingerprint, shared } from './pace.ts'

test('a burst of changes becomes one reload now and one after the gap', () => {
  mock.timers.enable({ apis: ['setTimeout', 'Date'] })
  let runs = 0
  const reload = atMostEvery(1000, () => { runs++ })
  reload.ask()
  mock.timers.tick(0)
  assert.equal(runs, 1)
  for (let i = 0; i < 20; i++) { reload.ask(); mock.timers.tick(20) }
  assert.equal(runs, 1)
  mock.timers.tick(600)
  assert.equal(runs, 2)
  mock.timers.tick(5000)
  assert.equal(runs, 2)
  reload.ask()
  reload.stop()
  mock.timers.tick(5000)
  assert.equal(runs, 2)
  mock.timers.reset()
})

test('screens asking for the same list at once share one request, and ask again afterwards', async () => {
  let calls = 0
  const load = () => new Promise((r) => setImmediate(() => r(++calls)))
  const [a, b] = await Promise.all([shared('people', load), shared('people', load)])
  assert.deepEqual([a, b, calls], [1, 1, 1])
  assert.equal(await shared('people', load), 2)
  await assert.rejects(shared('bad', () => Promise.reject(new Error('down'))))
  assert.equal(await shared('bad', () => Promise.resolve('up')), 'up')
})

test('a request that has been running for a while is not reused, so a newer change is not missed', async () => {
  mock.timers.enable({ apis: ['Date'] })
  let calls = 0, release
  const gate = new Promise((r) => { release = r })
  const load = () => { const n = ++calls; return gate.then(() => n) }
  const first = shared('slow', load)
  mock.timers.tick(500)
  const second = shared('slow', load)
  release()
  assert.deepEqual([await first, await second], [1, 2])
  mock.timers.reset()
})

test('unchanged results are recognised, including maps', () => {
  assert.equal(fingerprint([{ a: 1 }]), fingerprint([{ a: 1 }]))
  assert.notEqual(fingerprint(new Map([['p', 1]])), fingerprint(new Map([['p', 2]])))
  // a photo is compared by its size and ending, not copied into the comparison each time
  const photo = 'x'.repeat(500000)
  assert.ok(fingerprint([photo]).length < 200)
  assert.notEqual(fingerprint([photo]), fingerprint([photo + 'y']))
})

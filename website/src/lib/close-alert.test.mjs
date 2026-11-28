import test from 'node:test'
import assert from 'node:assert/strict'
import { closeAlert } from './close-alert.ts'

/** Remembers the database calls; `open` is how many requests or SOS alerts are still unanswered. */
function fakeDb({ type = 'emergency_sos', open = 0, fail } = {}) {
  const calls = []
  return {
    calls,
    rpc: async (name) => { calls.push(name); return { error: fail === name ? { message: 'no' } : null } },
    from: () => {
      let list = false
      const query = {
        select: () => query, eq: () => query,
        in: () => { list = true; return query },
        limit: () => query,
        maybeSingle: () => query,
        then: (done) => done({ data: list ? Array(open).fill({ id: 'x' }) : { patient_id: 'p1', type }, error: null }),
      }
      return query
    },
  }
}

test('marking the last SOS or request safe also clears "needs help"', async () => {
  for (const type of ['emergency_sos', 'support_request']) {
    const db = fakeDb({ type })
    assert.equal((await closeAlert(db, 'a1')).error, null)
    assert.deepEqual(db.calls, ['resolve_alert', 'end_support'])
  }
})

test('the flag stays while another request is open, and for other kinds of alert', async () => {
  for (const setup of [{ open: 1 }, { type: 'cardiac' }]) {
    const db = fakeDb(setup)
    await closeAlert(db, 'a1')
    assert.deepEqual(db.calls, ['resolve_alert'])
  }
})

test('a refused change is reported and nothing else happens', async () => {
  const db = fakeDb({ fail: 'resolve_alert' })
  assert.equal((await closeAlert(db, 'a1')).error.message, 'no')
  assert.deepEqual(db.calls, ['resolve_alert'])
})

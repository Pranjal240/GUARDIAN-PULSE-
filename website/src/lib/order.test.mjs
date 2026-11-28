import test from 'node:test'
import assert from 'node:assert/strict'
import { byOrder, isActiveNow } from './order.ts'

const now = Date.parse('2026-11-28T08:00:00Z')
const p = (name, minutesAgo, urgency = 1) => ({ name, urgency, last_active: minutesAgo == null ? null : new Date(now - minutesAgo * 60000).toISOString() })
const people = [p('Never', null, 0), p('Yesterday', 1440), p('Here', 1), p('Hour', 60, 0), p('Urgent here', 3, 0), p('Also never', null)]
const names = (order) => [...people].sort(byOrder(order, now, (x) => x, (x) => x.urgency)).map((x) => x.name)

test('people using the app now come first, then the rest; urgent before others, then most recently seen', () => {
  assert.deepEqual(names('active'), ['Urgent here', 'Here', 'Hour', 'Never', 'Yesterday', 'Also never'])
})

test('the list can be ordered by name instead', () => {
  assert.deepEqual(names('name'), ['Also never', 'Here', 'Hour', 'Never', 'Urgent here', 'Yesterday'])
})

test('active now means seen in the last five minutes', () => {
  assert.equal(isActiveNow(p('a', 4), now), true)
  assert.equal(isActiveNow(p('b', 6), now), false)
  assert.equal(isActiveNow(p('c', null), now), false)
})

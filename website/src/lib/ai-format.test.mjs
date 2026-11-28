import test from 'node:test'
import assert from 'node:assert/strict'
import { blocks } from './ai-format.ts'

test('an answer is split into a summary, titled lists and a next step', () => {
  const out = blocks('Two people need a look.\n\nUrgent:\n• Asha — high — heart rate 138 [1]\n- Rohan — watch\n\n## Next\n1. Call Asha\n2) Check the readings\nNext step: open the record of Asha.')
  assert.deepEqual(out, [
    { type: 'text', text: 'Two people need a look.' },
    { type: 'title', text: 'Urgent' },
    { type: 'list', ordered: false, items: ['Asha — high — heart rate 138 [1]', 'Rohan — watch'] },
    { type: 'title', text: 'Next' },
    { type: 'list', ordered: true, items: ['Call Asha', 'Check the readings'] },
    { type: 'text', label: 'Next step', text: 'open the record of Asha.' },
  ])
})

test('half-arrived text and ordinary sentences stay as they are', () => {
  assert.deepEqual(blocks('Heart rate is 72: that is normal.'), [{ type: 'text', text: 'Heart rate is 72: that is normal.' }])
  assert.deepEqual(blocks('Readings:\n• '), [{ type: 'title', text: 'Readings' }])
  assert.deepEqual(blocks(''), [])
})

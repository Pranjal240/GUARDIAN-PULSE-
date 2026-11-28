import { test } from 'node:test'
import assert from 'node:assert/strict'
import { postedBpm } from './ecg-live.ts'

test('only a whole, believable heart rate is accepted', () => {
  assert.equal(postedBpm({ bpm: 72 }), 72)
  for (const bad of [null, 'x', {}, { bpm: '72' }, { bpm: 72.5 }, { bpm: 29 }, { bpm: 221 }, { bpm: NaN }])
    assert.equal(postedBpm(bad), null)
})

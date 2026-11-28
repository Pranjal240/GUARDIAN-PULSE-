import { test } from 'node:test'
import assert from 'node:assert/strict'
import { WAVE_POINTS, monitorPost, packetSamples, postedBpm } from './ecg-live.ts'

test('samples are read from every Bluetooth packet layout', () => {
  const read = (...bytes) => packetSamples(new DataView(new Uint8Array(bytes).buffer))
  assert.deepEqual(read(1, 8, 0, 0, 0, 0, 0, 2, 9, 0, 0, 0, 0, 0), [2048, 2304]) // NPG-Lite block
  assert.deepEqual(read(0xc7, 0x7c, 1, 8, 0, 9, 0), [2048, 2304]) // UART frame
  assert.deepEqual(read(8, 0), [2048])
  assert.deepEqual(read(1), [])
})

test('only a whole, believable heart rate is accepted', () => {
  assert.equal(postedBpm(72), 72)
  for (const bad of [null, '72', 72.5, 29, 221, NaN]) assert.equal(postedBpm(bad), null)
})

test('a monitor post may lack a heart rate but may not carry a wrong one', () => {
  assert.deepEqual(monitorPost({ bpm: null, start: true }), { bpm: null, start: true, end: false, wave: [] })
  assert.deepEqual(monitorPost({ bpm: 80, wave: [0.1, -0.2] }), { bpm: 80, start: false, end: false, wave: [0.1, -0.2] })
  assert.equal(monitorPost({ end: true }).end, true)
  for (const bad of [null, 'x', { bpm: 500 }, { wave: 'x' }, { wave: [9] }, { wave: [NaN] }, { wave: Array(WAVE_POINTS + 1).fill(0) }])
    assert.equal(monitorPost(bad), null)
})

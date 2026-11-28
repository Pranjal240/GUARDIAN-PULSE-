import { test } from 'node:test'
import assert from 'node:assert/strict'
import { R_AT, beatValue, contraction, monitorSignal, rhythm } from './ecg.ts'

test('a normal beat has P before a tall narrow R, a small Q and S, then an upright T', () => {
  const rr = 0.85
  const at = (t) => beatValue(t, rr)
  assert.ok(Math.abs(at(R_AT) - 1) < 0.06, 'R is the tallest point')
  assert.ok(at(R_AT - 0.17) > 0.08 && at(R_AT - 0.17) < 0.2, 'P wave')
  assert.ok(at(R_AT - 0.035) < -0.04, 'Q dips')
  assert.ok(at(R_AT + 0.032) < -0.12, 'S dips')
  assert.ok(at(R_AT + 0.25) > 0.18, 'T wave')
  assert.ok(Math.abs(at(0)) < 0.02 && Math.abs(at(rr - 0.03)) < 0.03, 'flat between beats')
})

test('a blocked artery lifts the ST segment', () => {
  const st = R_AT + 0.1
  assert.ok(beatValue(st, 0.85, 1) - beatValue(st, 0.85, 0) > 0.2)
  assert.ok(Math.abs(beatValue(0, 0.85, 1)) < 0.02, 'baseline unchanged')
})

test('atria squeeze first, ventricles follow the R wave, both relax', () => {
  assert.ok(contraction(R_AT - 0.1).atria > 0.8)
  assert.ok(contraction(R_AT - 0.1).ventricles < 0.05)
  assert.ok(contraction(R_AT + 0.15).ventricles > 0.9)
  assert.ok(contraction(R_AT + 0.6).ventricles < 0.05)
})

test('beat spacing follows the heart rate with natural variation', () => {
  const clock = rhythm()
  const gaps = []
  let last = 0, time = 0
  for (let i = 0; i < 6000; i++) {
    time += 0.01
    const beats = clock.beats
    clock.advance(0.01, 75)
    if (clock.beats !== beats) { gaps.push(time - last); last = time }
  }
  const body = gaps.slice(1)
  const mean = body.reduce((a, b) => a + b, 0) / body.length
  assert.ok(Math.abs(mean - 0.8) < 0.02, `mean ${mean}`)
  assert.ok(Math.max(...body) - Math.min(...body) > 0.015, 'not metronomic')
  assert.ok(body.every((g) => g > 0.74 && g < 0.86))
})

// a repeatable stand-in for chance
const seeded = (n = 1) => () => ((n = (n * 48271) % 2147483647) / 2147483647)
function record(seconds, input, signal = monitorSignal(seeded())) {
  const out = []
  for (let i = 0; i < seconds * 500; i++) out.push(signal.next(1 / 500, input))
  return out
}
const gaps = (samples) => samples.flatMap((s, i) => (s.beat ? [i / 500] : [])).map((t, i, all) => t - all[i - 1]).slice(1)
const spread = (values) => { const mean = values.reduce((a, b) => a + b, 0) / values.length; return Math.sqrt(values.reduce((a, v) => a + (v - mean) ** 2, 0) / values.length) }

test('the monitor marks one beat per heartbeat, at the peak of the R wave, from slow to very fast', () => {
  for (const bpm of [40, 72, 120, 180]) {
    const samples = record(60, { bpm })
    const beats = samples.filter((s) => s.beat)
    assert.ok(Math.abs(beats.length - bpm) <= 3, `${bpm} bpm gave ${beats.length} beats`)
    assert.ok(beats.every((s) => s.mv > 0.75 && s.mv < 1.3), 'each marked beat is on an R peak')
    assert.ok(samples.every((s) => Number.isFinite(s.mv) && s.mv > -0.6 && s.mv < 1.4))
  }
})

test('a higher heart rate variability gives less even beats, and a poor rhythm even less', () => {
  const calm = spread(gaps(record(90, { bpm: 70, hrv: 15 })))
  const varied = spread(gaps(record(90, { bpm: 70, hrv: 80 })))
  const poor = spread(gaps(record(90, { bpm: 70, hrv: 80, regularity: 30 })))
  assert.ok(varied > calm * 1.8, `${calm} then ${varied}`)
  assert.ok(poor > varied * 1.3, `${varied} then ${poor}`)
})

test('a very fast heart has no step where one beat hands over to the next', () => {
  const samples = record(20, { bpm: 170 })
  const jumps = samples.slice(1).map((s, i) => (s.beat || samples[i].beat ? 0 : Math.abs(s.mv - samples[i].mv)))
  assert.ok(Math.max(...jumps) < 0.2, `largest step ${Math.max(...jumps)}`)
})

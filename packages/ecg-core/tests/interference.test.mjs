import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { ECGProcessor } from '../src/processor.ts';

function generateInterferedEcg(i, bpm, sampleRate = 500) {
  const samplesPerBeat = (sampleRate * 60) / bpm;
  const phase = (i % samplesPerBeat) / samplesPerBeat;

  let v = 0;
  if (phase >= 0.10 && phase < 0.20) {
    v += 0.20 * Math.sin(((phase - 0.10) / 0.10) * Math.PI);
  } else if (phase >= 0.22 && phase < 0.24) {
    v -= 0.15 * Math.sin(((phase - 0.22) / 0.02) * Math.PI);
  } else if (phase >= 0.24 && phase < 0.28) {
    const mid = 0.26;
    const width = 0.02;
    v += 2.0 * (1 - Math.abs(phase - mid) / width);
  } else if (phase >= 0.28 && phase < 0.32) {
    v -= 0.35 * Math.sin(((phase - 0.28) / 0.04) * Math.PI);
  } else if (phase >= 0.40 && phase < 0.60) {
    v += 0.30 * Math.sin(((phase - 0.40) / 0.20) * Math.PI);
  }

  // Add strong 50 Hz powerline interference (amplitude = 0.8)
  const t = i / sampleRate;
  const mainsNoise = 0.8 * Math.sin(2 * Math.PI * 50 * t);

  const total = v + mainsNoise;
  const adc = Math.round(2048 + total * 700);
  return Math.max(0, Math.min(4095, adc));
}

describe('ECG with 50 Hz Powerline Interference', () => {
  it('correctly filters 50 Hz noise and tracks 75 BPM within ±3 BPM', () => {
    const processor = new ECGProcessor({ sampleRate: 500 });
    let lastReportedBpm = null;

    // 12 seconds of ECG corrupted with heavy 50Hz mains hum
    for (let i = 0; i < 6000; i++) {
      const raw = generateInterferedEcg(i, 75, 500);
      const out = processor.processSample(raw);
      if (out.bpm !== null) {
        lastReportedBpm = out.bpm;
      }
    }

    assert.ok(lastReportedBpm !== null, 'Expected BPM detection despite 50Hz interference');
    const diff = Math.abs(lastReportedBpm - 75);
    assert.ok(
      diff <= 3,
      `Detected BPM with 50Hz interference was ${lastReportedBpm}, expected 75 ± 3 (diff: ${diff})`
    );
  });
});

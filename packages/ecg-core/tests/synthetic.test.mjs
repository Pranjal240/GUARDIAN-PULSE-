import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { ECGProcessor } from '../src/processor.ts';

/**
 * Generates a realistic synthetic ECG lead sample at sample index i.
 * Models P-wave, Q-dip, tall R-peak, S-dip, and T-wave.
 */
function generateSyntheticEcgSample(sampleIdx, targetBpm, sampleRate = 500) {
  const samplesPerBeat = (sampleRate * 60) / targetBpm;
  const phase = (sampleIdx % samplesPerBeat) / samplesPerBeat; // 0..1

  let v = 0;
  // P-wave (atrial depolarization): phase 0.10 - 0.20
  if (phase >= 0.10 && phase < 0.20) {
    v += 0.20 * Math.sin(((phase - 0.10) / 0.10) * Math.PI);
  }
  // Q-dip: phase 0.22 - 0.24
  else if (phase >= 0.22 && phase < 0.24) {
    v -= 0.15 * Math.sin(((phase - 0.22) / 0.02) * Math.PI);
  }
  // Tall R-peak (ventricular depolarization): phase 0.24 - 0.28
  else if (phase >= 0.24 && phase < 0.28) {
    const mid = 0.26;
    const width = 0.02;
    v += 2.0 * (1 - Math.abs(phase - mid) / width);
  }
  // S-dip: phase 0.28 - 0.32
  else if (phase >= 0.28 && phase < 0.32) {
    v -= 0.35 * Math.sin(((phase - 0.28) / 0.04) * Math.PI);
  }
  // T-wave (ventricular repolarization): phase 0.40 - 0.60
  else if (phase >= 0.40 && phase < 0.60) {
    v += 0.30 * Math.sin(((phase - 0.40) / 0.20) * Math.PI);
  }

  // Convert voltage (-1..+2) to 12-bit ADC centered around 2048
  // Scale so R-peak reaches ~3800 ADC
  const adc = Math.round(2048 + v * 850);
  return Math.max(0, Math.min(4095, adc));
}

describe('Synthetic ECG Beat Detection & BPM Accuracy', () => {
  const targetRates = [50, 75, 110];

  for (const bpm of targetRates) {
    it(`detects ${bpm} BPM accurately within ±3 BPM`, () => {
      const processor = new ECGProcessor({ sampleRate: 500 });
      // Run for 12 seconds (6000 samples) to allow learning phase (2s) and BPM stabilization
      const totalSamples = 6000;
      let lastReportedBpm = null;
      let rPeakCount = 0;

      for (let i = 0; i < totalSamples; i++) {
        const rawAdc = generateSyntheticEcgSample(i, bpm, 500);
        const out = processor.processSample(rawAdc);

        if (out.isQRS) {
          rPeakCount++;
        }
        if (out.bpm !== null) {
          lastReportedBpm = out.bpm;
        }
      }

      assert.ok(lastReportedBpm !== null, `Expected valid BPM for ${bpm} BPM test, got null`);
      const error = Math.abs(lastReportedBpm - bpm);
      assert.ok(
        error <= 3,
        `Expected BPM ${bpm} ± 3, got ${lastReportedBpm} (error: ${error})`
      );
    });
  }

  it('reports every located R peak once, shortly after it happens', () => {
    const processor = new ECGProcessor({ sampleRate: 500 });
    const lags = [];
    for (let i = 0; i < 6000; i++) {
      const out = processor.processSample(generateSyntheticEcgSample(i, 75, 500));
      if (out.isRPeak) lags.push(i - out.rPeakIndex);
    }
    // 12 s at 75 BPM is 15 beats, less the 2 s the detector spends learning
    assert.ok(lags.length >= 10 && lags.length <= 15, `got ${lags.length} R peaks`);
    assert.ok(lags.every((lag) => lag >= 0 && lag <= 100), `lags ${lags}`);
  });

  it('automatically detects inverted Lead I polarity and computes BPM accurately', () => {
    const processor = new ECGProcessor({ sampleRate: 500 });
    const targetBpm = 72;
    const totalSamples = 6000;
    let lastReportedBpm = null;
    let invertedDetected = false;

    for (let i = 0; i < totalSamples; i++) {
      // Inverted signal: subtract excursion from baseline
      const normalAdc = generateSyntheticEcgSample(i, targetBpm, 500);
      const invertedAdc = 4096 - normalAdc; // Invert around mid-scale
      const out = processor.processSample(invertedAdc);

      if (out.isInverted) {
        invertedDetected = true;
      }
      if (out.bpm !== null) {
        lastReportedBpm = out.bpm;
      }
    }

    assert.ok(invertedDetected, 'Expected auto-polarity detection to flag isInverted=true');
    assert.ok(lastReportedBpm !== null, 'Expected valid BPM even with inverted electrode polarity');
    const error = Math.abs(lastReportedBpm - targetBpm);
    assert.ok(
      error <= 3,
      `Expected BPM ${targetBpm} ± 3 for inverted lead, got ${lastReportedBpm} (error: ${error})`
    );
  });
});

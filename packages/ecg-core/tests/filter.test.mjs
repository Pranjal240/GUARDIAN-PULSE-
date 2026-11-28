import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { ECGFilterCascade } from '../src/biquad.ts';

describe('ECG Biquad Filter Frequency Response (500 Hz)', () => {
  it('blocks DC (0 Hz) offset completely', () => {
    const filter = new ECGFilterCascade();
    const dcInput = 0.5; // Constant DC offset
    let lastOutput = 0;

    // Run for 3 seconds (1500 samples)
    for (let i = 0; i < 1500; i++) {
      lastOutput = filter.process(dcInput);
    }

    // DC must be attenuated to near 0 (< 0.005, >40 dB attenuation)
    assert.ok(Math.abs(lastOutput) < 0.005, `DC output ${lastOutput} should be near 0`);
  });

  it('rejects 50 Hz powerline interference by >95%', () => {
    const filter = new ECGFilterCascade();
    const sampleRate = 500;
    const freq = 50;
    const inputAmp = 1.0;
    let maxOutputInSteadyState = 0;

    // Run for 2 seconds (1000 samples)
    for (let i = 0; i < 1000; i++) {
      const t = i / sampleRate;
      const input = inputAmp * Math.sin(2 * Math.PI * freq * t);
      const out = filter.process(input);

      // Measure amplitude in the last 250 samples (steady state)
      if (i > 750) {
        if (Math.abs(out) > maxOutputInSteadyState) {
          maxOutputInSteadyState = Math.abs(out);
        }
      }
    }

    // 50 Hz must be suppressed by at least 95% (remaining amplitude < 0.05)
    assert.ok(
      maxOutputInSteadyState < 0.05,
      `50 Hz output amplitude ${maxOutputInSteadyState} should be suppressed below 0.05`
    );
  });

  it('passes 10 Hz QRS passband frequency unattenuated', () => {
    const filter = new ECGFilterCascade();
    const sampleRate = 500;
    const freq = 10;
    const inputAmp = 0.5;
    let maxOutput = 0;

    // Run for 2 seconds (1000 samples)
    for (let i = 0; i < 1000; i++) {
      const t = i / sampleRate;
      const input = inputAmp * Math.sin(2 * Math.PI * freq * t);
      const out = filter.process(input);

      // Measure amplitude in steady state
      if (i > 600) {
        if (Math.abs(out) > maxOutput) {
          maxOutput = Math.abs(out);
        }
      }
    }

    // 10 Hz gain should be near 1.0 (between 0.40 and 0.55 for 0.5 input)
    assert.ok(
      maxOutput >= 0.40 && maxOutput <= 0.55,
      `10 Hz peak output ${maxOutput} should be close to input amplitude 0.5`
    );
  });
});

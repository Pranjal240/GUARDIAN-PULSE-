import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { ECGProcessor } from '../src/processor.ts';

describe('Noise, Flatline and Disconnect Rejection', () => {
  it('flatline input results in signalGood=false and blank BPM ("--")', () => {
    const processor = new ECGProcessor();
    let finalOutput = null;

    // Constant mid-scale ADC (2048) = flatline
    for (let i = 0; i < 2000; i++) {
      finalOutput = processor.processSample(2048);
    }

    assert.equal(finalOutput.signalGood, false, 'Flatline should register signalGood = false');
    assert.equal(finalOutput.bpm, null, 'Flatline should yield null BPM ("--")');
  });

  it('pure white noise does not report regular BPM', () => {
    const processor = new ECGProcessor();
    let finalOutput = null;

    // Seeded random pseudo-white noise
    let seed = 123456789;
    const pseudoRandom = () => {
      seed = (seed * 1103515245 + 12345) & 0x7fffffff;
      return seed / 0x7fffffff;
    };

    // 6 seconds of pure random noise
    for (let i = 0; i < 3000; i++) {
      const rawAdc = Math.floor(pseudoRandom() * 4096);
      finalOutput = processor.processSample(rawAdc);
    }

    assert.equal(finalOutput.isRegular, false, 'White noise should not be regular rhythm');
    assert.equal(finalOutput.bpm, null, 'White noise must output null BPM ("--")');
  });
});

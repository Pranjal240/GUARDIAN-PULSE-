// SPDX-License-Identifier: GPL-3.0-or-later
// Adapted from NPG Lite Cardio (github.com/upsidedownlabs/NPG-Lite-Cardio)

import type { BiquadCoeffs } from './types';

export class BiquadSection {
  private b0: number;
  private b1: number;
  private b2: number;
  private a1: number;
  private a2: number;
  private z1: number = 0;
  private z2: number = 0;

  constructor(coeffs: BiquadCoeffs) {
    this.b0 = coeffs.b[0];
    this.b1 = coeffs.b[1];
    this.b2 = coeffs.b[2];
    this.a1 = coeffs.a[1];
    this.a2 = coeffs.a[2];
  }

  public step(input: number): number {
    const w = input - this.a1 * this.z1 - this.a2 * this.z2;
    const out = this.b0 * w + this.b1 * this.z1 + this.b2 * this.z2;
    this.z2 = this.z1;
    this.z1 = w;
    return out;
  }

  public reset(): void {
    this.z1 = 0;
    this.z2 = 0;
  }
}

// Precalculated biquad filter coefficients for 500 Hz sample rate
export const COEFFS_500HZ: Record<string, BiquadCoeffs> = {
  // 0.5 Hz high-pass filter (removes DC offset and respiration wander)
  HP: {
    b: [0.99556697, -1.99113394, 0.99556697],
    a: [1.0, -1.99111429, 0.99115360]
  },
  // 50 Hz twin notch filter section 1 (removes AC powerline mains hum)
  Notch1: {
    b: [0.96508099, -1.56202714, 0.96508099],
    a: [1.0, -1.56858163, 0.96424138]
  },
  // 50 Hz twin notch filter section 2
  Notch2: {
    b: [1.0, -1.61854514, 1.0],
    a: [1.0, -1.61100358, 0.96592171]
  },
  // 60 Hz notch filter (removes USB charger switching and 60 Hz grid harmonics)
  Notch60Hz: {
    b: [0.93593111, -1.36452883, 0.93593111],
    a: [1.0, -1.36452883, 0.87186221]
  },
  // 30 Hz low-pass filter (suppresses high-frequency EMG muscle artifacts)
  LP: {
    b: [0.02785977, 0.05571953, 0.02785977],
    a: [1.0, -1.47548044, 0.58691951]
  }
};

/**
 * 10-point moving average filter specifically tuned for 500 Hz sample rate.
 * Has exact analytical transmission zeroes at 50 Hz, 100 Hz, 150 Hz, and 200 Hz,
 * completely wiping out AC powerline mains hum and all its harmonics.
 */
export class Mains50HzFilter {
  private buf: Float64Array = new Float64Array(10);
  private idx: number = 0;
  private sum: number = 0;

  public process(sample: number): number {
    this.sum -= this.buf[this.idx];
    this.buf[this.idx] = sample;
    this.sum += sample;
    this.idx = (this.idx + 1) % 10;
    return this.sum / 10;
  }

  public reset(): void {
    this.buf.fill(0);
    this.idx = 0;
    this.sum = 0;
  }
}

export class ECGFilterCascade {
  private hp: BiquadSection;
  private notch1: BiquadSection;
  private notch2: BiquadSection;
  private notch60: BiquadSection;
  private lp: BiquadSection;
  private mains50Hz: Mains50HzFilter;

  constructor() {
    this.hp = new BiquadSection(COEFFS_500HZ.HP);
    this.notch1 = new BiquadSection(COEFFS_500HZ.Notch1);
    this.notch2 = new BiquadSection(COEFFS_500HZ.Notch2);
    this.notch60 = new BiquadSection(COEFFS_500HZ.Notch60Hz);
    this.lp = new BiquadSection(COEFFS_500HZ.LP);
    this.mains50Hz = new Mains50HzFilter();
  }

  public process(sample: number, enableMainsNotch: boolean = true): number {
    const s1 = this.hp.step(sample);
    const s2 = this.notch1.step(s1);
    const s3 = this.notch2.step(s2);
    const s4 = this.notch60.step(s3);
    const s5 = this.lp.step(s4);
    return enableMainsNotch ? this.mains50Hz.process(s5) : s5;
  }

  public reset(): void {
    this.hp.reset();
    this.notch1.reset();
    this.notch2.reset();
    this.notch60.reset();
    this.lp.reset();
    this.mains50Hz.reset();
  }
}

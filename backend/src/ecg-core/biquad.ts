// SPDX-License-Identifier: GPL-3.0-or-later
// Adapted from NPG Lite Cardio (github.com/upsidedownlabs/NPG-Lite-Cardio)

import type { BiquadCoeffs } from './types.ts';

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
  // 30 Hz low-pass filter (suppresses high-frequency EMG muscle artifacts)
  LP: {
    b: [0.02785977, 0.05571953, 0.02785977],
    a: [1.0, -1.47548044, 0.58691951]
  }
};

export class ECGFilterCascade {
  private hp: BiquadSection;
  private notch1: BiquadSection;
  private notch2: BiquadSection;
  private lp: BiquadSection;

  constructor() {
    this.hp = new BiquadSection(COEFFS_500HZ.HP);
    this.notch1 = new BiquadSection(COEFFS_500HZ.Notch1);
    this.notch2 = new BiquadSection(COEFFS_500HZ.Notch2);
    this.lp = new BiquadSection(COEFFS_500HZ.LP);
  }

  public process(sample: number): number {
    const s1 = this.hp.step(sample);
    const s2 = this.notch1.step(s1);
    const s3 = this.notch2.step(s2);
    const s4 = this.lp.step(s3);
    return s4;
  }

  public reset(): void {
    this.hp.reset();
    this.notch1.reset();
    this.notch2.reset();
    this.lp.reset();
  }
}

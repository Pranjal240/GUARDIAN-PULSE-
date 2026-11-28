// SPDX-License-Identifier: GPL-3.0-or-later
// Adapted from NPG Lite Cardio (github.com/upsidedownlabs/NPG-Lite-Cardio)

export interface ECGCoreOptions {
  sampleRate?: number;
  minBpm?: number;
  maxBpm?: number;
  invert?: boolean | null; // null = auto-detect, true = force invert, false = normal
}

export interface ECGSampleOutput {
  sampleIndex: number;
  raw: number;
  normalized: number;
  filtered: number;
  isInverted: boolean;
  signalGood: boolean;
  isQRS: boolean;
  isRPeak: boolean;
  rPeakIndex: number | null;
  bpm: number | null;
  isRegular: boolean;
  rrIntervalMs: number | null;
}

export interface BiquadCoeffs {
  b: [number, number, number];
  a: [number, number, number];
}

// SPDX-License-Identifier: GPL-3.0-or-later
// Adapted from NPG Lite Cardio (github.com/upsidedownlabs/NPG-Lite-Cardio)

export interface ECGCoreOptions {
  sampleRate?: number;
  minBpm?: number;
  maxBpm?: number;
}

export interface ECGSampleOutput {
  sampleIndex: number;
  raw: number;
  normalized: number;
  filtered: number;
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

// SPDX-License-Identifier: GPL-3.0-or-later
// Adapted from NPG Lite Cardio (github.com/upsidedownlabs/NPG-Lite-Cardio)

import type { ECGCoreOptions, ECGSampleOutput } from './types.ts';
import { ECGFilterCascade } from './biquad.ts';
import { PanTompkinsDetector } from './detector.ts';

export class ECGProcessor {
  private readonly sampleRate: number;
  private readonly minBpm: number;
  private readonly maxBpm: number;

  private filterCascade: ECGFilterCascade;
  private detector: PanTompkinsDetector;

  // Signal quality tracking
  private p: number = 0;
  private badSampleCount: number = 0;
  private wasSignalGood: boolean = false;

  // R-peak intervals & BPM calculation
  private rPeakIntervals: number[] = [];
  private lastRPeakIndex: number = -1;
  private currentBpm: number | null = null;
  private isRegularRhythm: boolean = false;

  // Total samples processed
  private sampleCounter: number = 0;

  constructor(options: ECGCoreOptions = {}) {
    this.sampleRate = options.sampleRate ?? 500;
    this.minBpm = options.minBpm ?? 40;
    this.maxBpm = options.maxBpm ?? 120;

    this.filterCascade = new ECGFilterCascade();
    this.detector = new PanTompkinsDetector();
    this.reset();
  }

  public reset(): void {
    this.filterCascade.reset();
    this.detector.reset();
    this.p = 0;
    this.badSampleCount = 0;
    this.wasSignalGood = false;
    this.rPeakIntervals = [];
    this.lastRPeakIndex = -1;
    this.currentBpm = null;
    this.isRegularRhythm = false;
    this.sampleCounter = 0;
  }

  /**
   * Process a single 12-bit ADC raw ECG sample in real-time.
   */
  public processSample(rawSample: number): ECGSampleOutput {
    const currentIndex = this.sampleCounter++;

    // 1. Clamp to 12-bit and normalize to [-1.0, +1.0]
    const raw = Math.max(0, Math.min(4095, rawSample));
    const x = (raw - 2047.5) * 2 / 4095;

    // 2. Exponential power tracking for signal quality
    this.p = 0.999 * this.p + 0.001 * x * x;
    const signalGood = this.p > 1e-4;

    // 3. Auto-recovery: If signal returns after >250 bad samples (500ms), reset filters & detector
    if (!signalGood) {
      this.badSampleCount++;
      this.wasSignalGood = false;
    } else {
      if (this.badSampleCount > 250) {
        this.filterCascade.reset();
        this.detector.reset();
        this.rPeakIntervals = [];
        this.lastRPeakIndex = -1;
        this.currentBpm = null;
      }
      this.badSampleCount = 0;
      this.wasSignalGood = true;
    }

    // 4. Cascaded Biquad Filtering (HP 0.5Hz -> Notch1 50Hz -> Notch2 50Hz -> LP 30Hz)
    const filtered = this.filterCascade.process(x);

    // 5. Pan-Tompkins QRS Detection
    const qrsResult = this.detector.process(filtered);

    // 6. BPM & Rhythm Regularity Calculation
    // When a QRS or R-peak is identified, calculate RR interval
    if (qrsResult.isQRS && qrsResult.qrsIndex !== null) {
      if (this.lastRPeakIndex >= 0) {
        const interval = qrsResult.qrsIndex - this.lastRPeakIndex;
        // Accept valid physiological interval range: 10 to 1500 samples (4000 BPM to 20 BPM)
        if (interval >= 10 && interval <= 1500) {
          this.rPeakIntervals.push(interval);
          if (this.rPeakIntervals.length > 8) {
            this.rPeakIntervals.shift();
          }

          // Calculate mean RR
          const sum = this.rPeakIntervals.reduce((a, b) => a + b, 0);
          const mean = sum / this.rPeakIntervals.length;

          // Standard deviation for regularity test
          if (this.rPeakIntervals.length >= 4) {
            const variance = this.rPeakIntervals.reduce((acc, val) => acc + Math.pow(val - mean, 2), 0) / this.rPeakIntervals.length;
            const stdDev = Math.sqrt(variance);
            this.isRegularRhythm = (stdDev / mean) < 0.25;
          } else {
            this.isRegularRhythm = false;
          }

          // At 500 Hz: (500 samples/sec * 60 sec/min) = 30000
          const calcBpm = (this.sampleRate * 60) / mean;

          // UI display constraints: show BPM only if regular, signal is good, and within safe display limits
          if (this.isRegularRhythm && signalGood && calcBpm >= this.minBpm && calcBpm <= this.maxBpm) {
            this.currentBpm = Math.round(calcBpm);
          } else {
            this.currentBpm = null;
          }
        }
      }
      this.lastRPeakIndex = qrsResult.qrsIndex;
    }

    // If signal is not good, BPM blanks immediately
    const outputBpm = signalGood && this.isRegularRhythm ? this.currentBpm : null;

    return {
      sampleIndex: currentIndex,
      raw,
      normalized: x,
      filtered,
      signalGood,
      isQRS: qrsResult.isQRS,
      isRPeak: qrsResult.isRPeak,
      rPeakIndex: qrsResult.rPeakIndex,
      bpm: outputBpm,
      isRegular: this.isRegularRhythm,
      rrIntervalMs: qrsResult.rrIntervalSamples ? Math.round((qrsResult.rrIntervalSamples / this.sampleRate) * 1000) : null
    };
  }
}

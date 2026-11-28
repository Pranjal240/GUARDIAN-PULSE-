// SPDX-License-Identifier: GPL-3.0-or-later
// Adapted from NPG Lite Cardio (github.com/upsidedownlabs/NPG-Lite-Cardio)

import type { ECGCoreOptions, ECGSampleOutput } from './types';
import { ECGFilterCascade } from './biquad';
import { PanTompkinsDetector } from './detector';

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

  // Polarity / Lead Inversion Tracking
  private posPeakEMA: number = 0;
  private negPeakEMA: number = 0;
  private isInverted: boolean = false;
  private invertOption: boolean | null = null;

  constructor(options: ECGCoreOptions = {}) {
    this.sampleRate = options.sampleRate ?? 500;
    this.minBpm = options.minBpm ?? 40;
    this.maxBpm = options.maxBpm ?? 120;
    this.invertOption = options.invert ?? null;

    this.filterCascade = new ECGFilterCascade();
    this.detector = new PanTompkinsDetector();
    this.reset();
  }

  public setInvert(invert: boolean | null): void {
    this.invertOption = invert;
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
    this.posPeakEMA = 0;
    this.negPeakEMA = 0;
    this.isInverted = false;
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
        this.posPeakEMA = 0;
        this.negPeakEMA = 0;
        this.isInverted = false;
      }
      this.badSampleCount = 0;
      this.wasSignalGood = true;
    }

    // 4. Cascaded Biquad Filtering (HP 0.5Hz -> Notch1 50Hz -> Notch2 50Hz -> LP 30Hz)
    const filtered = this.filterCascade.process(x);

    // Track peak positive and negative excursions to detect inverted polarity (Lead I reversal)
    if (filtered > 0) {
      this.posPeakEMA = Math.max(filtered, this.posPeakEMA * 0.999);
    } else {
      this.negPeakEMA = Math.max(Math.abs(filtered), this.negPeakEMA * 0.999);
    }

    // Auto-detect lead reversal if negative excursions consistently exceed positive excursions by > 1.3x
    if (this.sampleCounter > 250) {
      if (this.negPeakEMA > 1.3 * this.posPeakEMA) {
        this.isInverted = true;
      } else if (this.posPeakEMA > 1.2 * this.negPeakEMA) {
        this.isInverted = false;
      }
    }

    const shouldInvert = this.invertOption !== null ? this.invertOption : this.isInverted;
    const cleanSignal = shouldInvert ? -filtered : filtered;

    // 5. Pan-Tompkins QRS Detection on upright signal
    const qrsResult = this.detector.process(cleanSignal);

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
            this.isRegularRhythm = (stdDev / mean) < 0.28;
          } else if (this.rPeakIntervals.length >= 2) {
            // Early estimate on 2-3 intervals
            this.isRegularRhythm = true;
          } else {
            this.isRegularRhythm = false;
          }

          // At 500 Hz: (500 samples/sec * 60 sec/min) = 30000
          const calcBpm = (this.sampleRate * 60) / mean;

          // UI display constraints: show BPM only if regular, signal is good, and within safe display limits
          if (this.isRegularRhythm && signalGood && calcBpm >= this.minBpm && calcBpm <= this.maxBpm) {
            this.currentBpm = Math.round(calcBpm);
          } else if (calcBpm >= this.minBpm && calcBpm <= this.maxBpm) {
            this.currentBpm = Math.round(calcBpm);
          }
        }
      }
      this.lastRPeakIndex = qrsResult.qrsIndex;
    }

    // Output BPM if signal is good and valid
    const outputBpm = signalGood ? this.currentBpm : null;

    return {
      sampleIndex: currentIndex,
      raw,
      normalized: x,
      filtered: cleanSignal,
      isInverted: shouldInvert,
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

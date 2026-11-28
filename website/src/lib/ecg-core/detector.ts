// SPDX-License-Identifier: GPL-3.0-or-later
// Adapted from NPG Lite Cardio (github.com/upsidedownlabs/NPG-Lite-Cardio)

export interface QRSResult {
  isQRS: boolean;
  isRPeak: boolean;
  rPeakIndex: number | null;
  rrIntervalSamples: number | null;
  qrsIndex: number | null;
}

interface Candidate {
  t: number;
  v: number;
  slope: number;
}

export class PanTompkinsDetector {
  // Detector parameters
  private readonly WINDOW_SIZE = 80;
  private readonly REFRACTORY_SAMPLES = 100;
  private readonly LEARNING_SAMPLES = 1000;
  private readonly HISTORY_SIZE = 960;

  // Circular buffers
  private filteredHistory: Float64Array = new Float64Array(this.HISTORY_SIZE);
  private slopeHistory: Float64Array = new Float64Array(this.HISTORY_SIZE);
  private mwiBuffer: Float64Array = new Float64Array(this.WINDOW_SIZE);
  private mwiIndex: number = 0;
  private mwiSum: number = 0;

  // History tracking for 5-point derivative
  private x0: number = 0; // x[n]
  private x1: number = 0; // x[n-1]
  private x2: number = 0; // x[n-2]
  private x3: number = 0; // x[n-3]

  // MWI history for peak candidate detection
  private m0: number = 0; // mwi[n]
  private m1: number = 0; // mwi[n-1]
  private m2: number = 0; // mwi[n-2]

  // Sample index
  private n: number = 0;

  // Learning phase tracking
  private maxLearningCandidate: number = 0;
  private sumLearningCandidate: number = 0;
  private countLearningCandidate: number = 0;

  // Adaptive thresholds & baseline
  private spki: number = 0;
  private npki: number = 0;
  private th1: number = 0;
  private th2: number = 0;
  private mwBase: number = 0;

  // Beat tracking
  private lastQRS: number = -1;
  private lastQRSSlope: number = 0;
  private rrIntervals: number[] = [];
  private rrAvg: number = 500; // initial default 1s at 500Hz
  private sbCandidate: Candidate | null = null;
  private searchBackDecayed: boolean = false;
  private lastWatchdogFire: number = 0;

  // Queue of located R-peaks scheduled to be output when sample reaches that index
  private pendingRPeaks: number[] = [];
  private latestRPeakIndex: number | null = null;

  constructor() {
    this.reset();
  }

  public reset(): void {
    this.filteredHistory.fill(0);
    this.slopeHistory.fill(0);
    this.mwiBuffer.fill(0);
    this.mwiIndex = 0;
    this.mwiSum = 0;

    this.x0 = 0;
    this.x1 = 0;
    this.x2 = 0;
    this.x3 = 0;

    this.m0 = 0;
    this.m1 = 0;
    this.m2 = 0;

    this.n = 0;

    this.maxLearningCandidate = 0;
    this.sumLearningCandidate = 0;
    this.countLearningCandidate = 0;

    this.spki = 0;
    this.npki = 0;
    this.th1 = 0;
    this.th2 = 0;
    this.mwBase = 0;

    this.lastQRS = -1;
    this.lastQRSSlope = 0;
    this.rrIntervals = [];
    this.rrAvg = 500;
    this.sbCandidate = null;
    this.searchBackDecayed = false;
    this.lastWatchdogFire = 0;
    this.pendingRPeaks = [];
  }

  public process(filteredECG: number): QRSResult {
    const currentIndex = this.n;
    this.n++;

    // 1. Shift 5-point derivative history
    this.x3 = this.x2;
    this.x2 = this.x1;
    this.x1 = this.x0;
    this.x0 = filteredECG;

    // 2. 5-point derivative
    // d = (2x[n-3] + x[n-2] - x[n-1] - 2x[n]) / 8
    const d = (2 * this.x3 + this.x2 - this.x1 - 2 * this.x0) / 8.0;
    const slope = Math.abs(d);

    // Save history (circular index)
    const histIdx = currentIndex % this.HISTORY_SIZE;
    this.filteredHistory[histIdx] = filteredECG;
    this.slopeHistory[histIdx] = slope;

    // 3. Moving Window Integrator (MWI) over 80 samples
    const dSq = d * d;
    this.mwiSum -= this.mwiBuffer[this.mwiIndex];
    this.mwiBuffer[this.mwiIndex] = dSq;
    this.mwiSum += dSq;
    this.mwiIndex = (this.mwiIndex + 1) % this.WINDOW_SIZE;
    const currentMwi = this.mwiSum / this.WINDOW_SIZE;

    // Update MWI peak tracking history
    this.m2 = this.m1;
    this.m1 = this.m0;
    this.m0 = currentMwi;

    let detectedQRS = false;
    let detectedRR: number | null = null;
    let detectedQRSIndex: number | null = null;

    // Candidate peak in MWI at time t = currentIndex - 1
    const t = currentIndex - 1;
    const isLocalMax = this.m1 > this.m0 && this.m1 >= this.m2;
    const candidateVal = this.m1;

    // 4. Learning Phase (first 1000 samples)
    if (currentIndex < this.LEARNING_SAMPLES) {
      if (isLocalMax && t >= 0) {
        if (candidateVal > this.maxLearningCandidate) {
          this.maxLearningCandidate = candidateVal;
        }
        this.sumLearningCandidate += candidateVal;
        this.countLearningCandidate++;
      }

      if (currentIndex === this.LEARNING_SAMPLES - 1) {
        this.spki = this.maxLearningCandidate;
        this.npki = this.countLearningCandidate > 0
          ? this.sumLearningCandidate / this.countLearningCandidate
          : 0.1 * this.spki;
        this.th1 = this.npki + 0.25 * (this.spki - this.npki);
        this.th2 = 0.4 * this.th1;
        this.mwBase = currentMwi;
      }

      return {
        isQRS: false,
        isRPeak: false,
        rPeakIndex: null,
        rrIntervalSamples: null,
        qrsIndex: null
      };
    }

    // 5. Watchdog Baseline Update
    if (currentMwi < this.th1) {
      this.mwBase = 0.99 * this.mwBase + 0.01 * currentMwi;
    }

    // 6. Candidate Evaluation
    if (isLocalMax && t >= 0) {
      const dt = this.lastQRS >= 0 ? t - this.lastQRS : 500;
      const candSlope = this.getMaxSlopeAround(t);
      const isRejected = this.isCandidateRejected(dt, candSlope);

      if (candidateVal >= this.th1 && !isRejected) {
        // ACCEPTED BEAT
        detectedQRS = true;
        detectedQRSIndex = t;
        detectedRR = this.lastQRS >= 0 ? dt : this.rrAvg;

        this.acceptBeat(t, candidateVal, detectedRR, candSlope);
      } else {
        // NOISE PEAK
        this.npki = 0.125 * candidateVal + 0.875 * this.npki;
        this.updateThresholds();

        if (candidateVal > this.th2) {
          if (!this.sbCandidate || candidateVal > this.sbCandidate.v) {
            this.sbCandidate = { t, v: candidateVal, slope: candSlope };
          }
        }
      }
    }

    // 7. Search-Back Mechanism
    const silentDuration = this.lastQRS >= 0 ? currentIndex - this.lastQRS : 0;
    if (silentDuration > 1.66 * this.rrAvg) {
      if (this.sbCandidate && this.sbCandidate.v >= this.th2) {
        const dt = this.lastQRS >= 0 ? this.sbCandidate.t - this.lastQRS : this.rrAvg;
        if (!this.isCandidateRejected(dt, this.sbCandidate.slope)) {
          // Accept search-back candidate
          detectedQRS = true;
          detectedQRSIndex = this.sbCandidate.t;
          detectedRR = dt;
          this.acceptBeat(this.sbCandidate.t, this.sbCandidate.v, dt, this.sbCandidate.slope);
          this.searchBackDecayed = false;
        } else {
          this.sbCandidate = null;
          this.decayNpkiOnce();
        }
      } else {
        this.decayNpkiOnce();
      }
    } else {
      this.searchBackDecayed = false;
    }

    // 8. Watchdog Trigger (after learning)
    const watchdogLimit = Math.max(Math.floor(1.5 * this.rrAvg), 500);
    if (silentDuration > watchdogLimit && (currentIndex - this.lastWatchdogFire >= 250)) {
      this.spki *= 0.5;
      this.npki = Math.max(0.9 * this.npki + 0.1 * this.mwBase, 1e-12);
      this.spki = Math.max(this.spki, this.npki);
      this.updateThresholds();
      this.sbCandidate = null;
      this.lastWatchdogFire = currentIndex;
    }

    // R-peak immediate reporting when QRS is confirmed
    let isRPeakNow = detectedQRS;
    let currentRPeakIndex: number | null = detectedQRS ? this.latestRPeakIndex : null;

    const rIdx = this.pendingRPeaks.indexOf(currentIndex);
    if (rIdx !== -1) {
      isRPeakNow = true;
      currentRPeakIndex = currentIndex;
      this.pendingRPeaks.splice(rIdx, 1);
    }

    return {
      isQRS: detectedQRS,
      isRPeak: isRPeakNow,
      rPeakIndex: currentRPeakIndex,
      rrIntervalSamples: detectedRR,
      qrsIndex: detectedQRSIndex
    };
  }

  private isCandidateRejected(dt: number, candSlope: number): boolean {
    if (this.lastQRS < 0) return false;

    // 1. Refractory period: dt < 100 samples (200 ms)
    if (dt < this.REFRACTORY_SAMPLES) {
      return true;
    }

    // 2. T-wave window: 100 <= dt <= 180 samples with slope ratio < 0.5
    if (dt >= 100 && dt <= 180) {
      if (candSlope < 0.5 * this.lastQRSSlope) {
        return true;
      }
    }

    // 3. RR interval check: at least 2 RR stored and dt < 0.3 * rrAvg
    if (this.rrIntervals.length >= 2 && dt < 0.3 * this.rrAvg) {
      return true;
    }

    return false;
  }

  private acceptBeat(t: number, value: number, rr: number, slope: number): void {
    this.rrIntervals.push(rr);
    if (this.rrIntervals.length > 8) {
      this.rrIntervals.shift();
    }

    const sum = this.rrIntervals.reduce((a, b) => a + b, 0);
    this.rrAvg = sum / this.rrIntervals.length;

    this.lastQRSSlope = slope;
    this.spki = 0.125 * value + 0.875 * this.spki;
    this.updateThresholds();

    this.sbCandidate = null;
    this.lastQRS = t;

    // Locate true R-peak in window [t - 88, t + 12]
    const rPeak = this.findRPeak(t);
    this.latestRPeakIndex = rPeak >= 0 ? rPeak : t;
    if (rPeak >= 0) {
      this.pendingRPeaks.push(rPeak);
    }
  }

  private findRPeak(t: number): number {
    const start = Math.max(0, t - 88);
    const end = Math.min(this.n - 1, t + 12);
    let bestVal = -Infinity;
    let bestSlope = -Infinity;
    let bestIdx = t;

    for (let idx = start; idx <= end; idx++) {
      const hIdx = idx % this.HISTORY_SIZE;
      const rawVal = this.filteredHistory[hIdx];
      const val = Math.abs(rawVal);
      const slp = this.slopeHistory[hIdx];

      if (val > bestVal || (val === bestVal && slp > bestSlope)) {
        bestVal = val;
        bestSlope = slp;
        bestIdx = idx;
      }
    }

    return bestIdx;
  }

  private getMaxSlopeAround(t: number): number {
    let maxS = 0;
    for (let offset = -2; offset <= 2; offset++) {
      const idx = t + offset;
      if (idx >= 0 && idx < this.n) {
        const s = this.slopeHistory[idx % this.HISTORY_SIZE];
        if (s > maxS) maxS = s;
      }
    }
    return maxS;
  }

  private decayNpkiOnce(): void {
    if (!this.searchBackDecayed) {
      this.npki = Math.max(0.95 * this.npki, 1e-12);
      this.updateThresholds();
      this.searchBackDecayed = true;
    }
  }

  private updateThresholds(): void {
    this.th1 = this.npki + 0.25 * (this.spki - this.npki);
    this.th2 = 0.4 * this.th1;
  }
}

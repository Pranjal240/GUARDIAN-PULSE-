// Pure physiological activity & telemetry model for per-patient vitals, history, and care records.
// Zero database or network dependencies so every rule is fast and unit-testable.

import type { AlertType, Mode } from "./data";

export type ActivityState =
  | "resting"
  | "light_activity"
  | "brisk_walk"
  | "recovery"
  | "elevated_stress"
  | "sleeping";

export interface VitalValues {
  bpm: number;
  spo2: number;
  hrv: number;
  stress: number;
  body_temp: number;
  resp_rate: number;
  bp_sys: number;
  bp_dia: number;
  heart_rhythm: number;
  tremor_score: number;
  seizure_risk: number;
  gait_stability: number;
  panic_score: number;
}

export interface PatientPersona {
  baseBpm: number;
  baseSpo2: number;
  baseHrv: number;
  baseStress: number;
  baseTemp: number;
  baseResp: number;
  baseBpSys: number;
  baseBpDia: number;
  baseRhythm: number;
  baseTremor: number;
  baseSeizure: number;
  baseGait: number;
  basePanic: number;
  activeTendency: number;
  stressTendency: number;
}

export type MetricSchedule = Record<keyof VitalValues, number>;

export interface PatientSimState {
  activity: ActivityState;
  phaseEndsAt: number;
  nextDueAt: number;
  nextHistoryAt: number;
  nextPresenceAt: number;
  metricDueAt: MetricSchedule;
  vitals: VitalValues;
}

const clamp = (v: number, lo: number, hi: number) =>
  Math.min(hi, Math.max(lo, v));
const round1 = (v: number) => Math.round(v * 10) / 10;

/** Stable 32-bit FNV-1a hash so every patient gets a distinct baseline and rhythm. */
export function hashString(input: string): number {
  let h = 2166136261;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

/** Deterministic PRNG seeded by patient id / timestamp for reproducible tests. */
export function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function personaFor(patientId: string, mode: Mode): PatientPersona {
  const r = mulberry32(hashString(patientId));
  const parkinson = mode === "parkinson";
  const sleep = mode === "sleep";
  return {
    baseBpm: Math.round(62 + r() * 19 + (sleep ? -8 : 0)),
    baseSpo2: Math.round(96 + r() * 3),
    baseHrv: Math.round(35 + r() * 28 + (sleep ? 10 : 0)),
    baseStress: Math.round(14 + r() * 20 + (sleep ? -6 : 0)),
    baseTemp: round1(97.7 + r() * 1.1),
    baseResp: Math.round(13 + r() * 5 + (sleep ? -2 : 0)),
    baseBpSys: Math.round(108 + r() * 20),
    baseBpDia: Math.round(68 + r() * 14),
    baseRhythm: Math.round(89 + r() * 9),
    baseTremor: Math.round((parkinson ? 15 : 2) + r() * (parkinson ? 10 : 6)),
    baseSeizure: Math.round(2 + r() * 5),
    baseGait: Math.round((parkinson ? 71 : 86) + r() * 10),
    basePanic: Math.round(6 + r() * 11),
    activeTendency: 0.25 + r() * 0.55,
    stressTendency: 0.1 + r() * 0.3,
  };
}

/**
 * Variable human-cadence update interval: mixes quick 3-4s bursts, steady 5-7s,
 * relaxed 7-8s, and quiet 9-10s intervals so updates look natural rather than robotic.
 */
export function pickNextIntervalMs(
  activity: ActivityState,
  rand: () => number = Math.random,
): number {
  const u = rand();
  if (activity === "brisk_walk" || activity === "elevated_stress") {
    if (u < 0.45) return Math.round(3100 + rand() * 1200); // 3.1 - 4.3 s
    if (u < 0.8) return Math.round(4800 + rand() * 2200); // 4.8 - 7.0 s
    return Math.round(7100 + rand() * 1500); // 7.1 - 8.6 s
  }
  if (activity === "sleeping") {
    if (u < 0.25) return Math.round(6500 + rand() * 1700); // 6.5 - 8.2 s
    return Math.round(8400 + rand() * 1900); // 8.4 - 10.3 s
  }
  if (u < 0.28) return Math.round(3200 + rand() * 1100); // 3.2 - 4.3 s
  if (u < 0.58) return Math.round(4600 + rand() * 2200); // 4.6 - 6.8 s
  if (u < 0.82) return Math.round(7000 + rand() * 1400); // 7.0 - 8.4 s
  return Math.round(8600 + rand() * 1700); // 8.6 - 10.3 s
}

export function pickNextActivity(
  current: ActivityState | null,
  mode: Mode,
  persona: PatientPersona,
  nowMs: number,
  rand: () => number = Math.random,
): { activity: ActivityState; durationMs: number } {
  if (mode === "sleep") {
    return {
      activity: "sleeping",
      durationMs: Math.round(90_000 + rand() * 90_000),
    };
  }
  const hour = new Date(nowMs).getHours();
  const lateNight = hour >= 23 || hour < 6;

  if (current === "brisk_walk") {
    return {
      activity: "recovery",
      durationMs: Math.round(35_000 + rand() * 40_000),
    };
  }
  if (current === "elevated_stress") {
    return {
      activity: "recovery",
      durationMs: Math.round(40_000 + rand() * 45_000),
    };
  }

  const u = rand();
  let next: ActivityState;
  if (lateNight && u < 0.55) {
    next = "sleeping";
  } else if (u < 0.38) {
    next = "resting";
  } else if (u < 0.38 + 0.34 * persona.activeTendency + 0.14) {
    next = "light_activity";
  } else if (u < 0.86) {
    next = "brisk_walk";
  } else if (u < 0.86 + 0.14 * persona.stressTendency + 0.04) {
    next = "elevated_stress";
  } else {
    next = "resting";
  }
  const durationMs = Math.round(45_000 + rand() * 95_000);
  return { activity: next, durationMs };
}

function targetFor(
  persona: PatientPersona,
  mode: Mode,
  activity: ActivityState,
): VitalValues {
  const parkinson = mode === "parkinson";
  switch (activity) {
    case "sleeping":
      return {
        bpm: clamp(persona.baseBpm - 10, 50, 72),
        spo2: clamp(persona.baseSpo2, 95, 100),
        hrv: clamp(persona.baseHrv + 12, 36, 82),
        stress: clamp(persona.baseStress - 8, 8, 22),
        body_temp: round1(clamp(persona.baseTemp - 0.4, 97.1, 98.5)),
        resp_rate: clamp(persona.baseResp - 2, 11, 16),
        bp_sys: clamp(persona.baseBpSys - 6, 98, 124),
        bp_dia: clamp(persona.baseBpDia - 5, 62, 80),
        heart_rhythm: clamp(persona.baseRhythm + 2, 88, 99),
        tremor_score: clamp(persona.baseTremor - (parkinson ? 3 : 1), 1, 22),
        seizure_risk: clamp(persona.baseSeizure, 2, 12),
        gait_stability: clamp(persona.baseGait, 70, 98),
        panic_score: clamp(persona.basePanic - 3, 4, 14),
      };
    case "light_activity":
      return {
        bpm: clamp(persona.baseBpm + 13, 72, 102),
        spo2: clamp(persona.baseSpo2, 95, 100),
        hrv: clamp(persona.baseHrv - 7, 25, 68),
        stress: clamp(persona.baseStress + 10, 18, 44),
        body_temp: round1(clamp(persona.baseTemp + 0.2, 97.6, 99.1)),
        resp_rate: clamp(persona.baseResp + 3, 15, 21),
        bp_sys: clamp(persona.baseBpSys + 8, 112, 134),
        bp_dia: clamp(persona.baseBpDia + 4, 70, 88),
        heart_rhythm: clamp(persona.baseRhythm - 1, 84, 97),
        tremor_score: clamp(persona.baseTremor + (parkinson ? 4 : 1), 2, 28),
        seizure_risk: clamp(persona.baseSeizure + 1, 2, 14),
        gait_stability: clamp(persona.baseGait - (parkinson ? 4 : 2), 68, 96),
        panic_score: clamp(persona.basePanic + 3, 6, 22),
      };
    case "brisk_walk":
      return {
        bpm: clamp(persona.baseBpm + 27, 88, 118),
        spo2: clamp(persona.baseSpo2 - 1, 94, 99),
        hrv: clamp(persona.baseHrv - 14, 21, 56),
        stress: clamp(persona.baseStress + 18, 28, 53),
        body_temp: round1(clamp(persona.baseTemp + 0.4, 97.9, 99.4)),
        resp_rate: clamp(persona.baseResp + 6, 18, 24),
        bp_sys: clamp(persona.baseBpSys + 15, 118, 138),
        bp_dia: clamp(persona.baseBpDia + 6, 74, 90),
        heart_rhythm: clamp(persona.baseRhythm - 2, 82, 96),
        tremor_score: clamp(persona.baseTremor + (parkinson ? 5 : 2), 2, 30),
        seizure_risk: clamp(persona.baseSeizure + 1, 2, 14),
        gait_stability: clamp(persona.baseGait - (parkinson ? 6 : 3), 65, 95),
        panic_score: clamp(persona.basePanic + 4, 6, 24),
      };
    case "recovery":
      return {
        bpm: clamp(persona.baseBpm + 6, 66, 92),
        spo2: clamp(persona.baseSpo2, 95, 100),
        hrv: clamp(persona.baseHrv - 2, 28, 72),
        stress: clamp(persona.baseStress + 4, 15, 36),
        body_temp: round1(clamp(persona.baseTemp + 0.1, 97.6, 99.0)),
        resp_rate: clamp(persona.baseResp + 1, 14, 19),
        bp_sys: clamp(persona.baseBpSys + 3, 108, 128),
        bp_dia: clamp(persona.baseBpDia + 2, 68, 84),
        heart_rhythm: clamp(persona.baseRhythm, 85, 98),
        tremor_score: clamp(persona.baseTremor, 2, 26),
        seizure_risk: clamp(persona.baseSeizure, 2, 12),
        gait_stability: clamp(persona.baseGait - 1, 70, 97),
        panic_score: clamp(persona.basePanic + 1, 5, 18),
      };
    case "elevated_stress":
      return {
        bpm: clamp(persona.baseBpm + 22, 86, 114),
        spo2: clamp(persona.baseSpo2 - 1, 94, 99),
        hrv: clamp(persona.baseHrv - 16, 18, 46),
        stress: clamp(persona.baseStress + 32, 42, 66),
        body_temp: round1(clamp(persona.baseTemp + 0.3, 97.8, 99.2)),
        resp_rate: clamp(persona.baseResp + 5, 17, 23),
        bp_sys: clamp(persona.baseBpSys + 14, 120, 138),
        bp_dia: clamp(persona.baseBpDia + 7, 76, 92),
        heart_rhythm: clamp(persona.baseRhythm - 7, 77, 90),
        tremor_score: clamp(persona.baseTremor + (parkinson ? 7 : 4), 4, 32),
        seizure_risk: clamp(persona.baseSeizure + 4, 4, 17),
        gait_stability: clamp(persona.baseGait - 6, 70, 92),
        panic_score: clamp(persona.basePanic + 15, 18, 34),
      };
    case "resting":
    default:
      return {
        bpm: persona.baseBpm,
        spo2: persona.baseSpo2,
        hrv: persona.baseHrv,
        stress: persona.baseStress,
        body_temp: persona.baseTemp,
        resp_rate: persona.baseResp,
        bp_sys: persona.baseBpSys,
        bp_dia: persona.baseBpDia,
        heart_rhythm: persona.baseRhythm,
        tremor_score: persona.baseTremor,
        seizure_risk: persona.baseSeizure,
        gait_stability: persona.baseGait,
        panic_score: persona.basePanic,
      };
  }
}

const stepToward = (
  prev: number,
  target: number,
  maxStep: number,
  lo: number,
  hi: number,
  rand: () => number,
) => {
  const diff = target - prev;
  const drift =
    Math.abs(diff) >= 6
      ? Math.sign(diff) * Math.min(maxStep, 2)
      : Math.abs(diff) >= 1
        ? Math.sign(diff)
        : 0;
  const micro = drift === 0 && rand() < 0.35 ? (rand() < 0.5 ? -1 : 1) : 0;
  return Math.round(clamp(prev + drift + micro, lo, hi));
};

const stepTempToward = (prev: number, target: number, rand: () => number) => {
  const diff = target - prev;
  if (Math.abs(diff) >= 0.15)
    return round1(clamp(prev + Math.sign(diff) * 0.1, 97.0, 99.6));
  if (rand() < 0.3)
    return round1(clamp(prev + (rand() < 0.5 ? -0.1 : 0.1), 97.0, 99.6));
  return prev;
};

/** Staggered per-vital physiological update intervals (ms) so vitals never all refresh together. */
export function initialMetricSchedule(
  nowMs: number,
  rand: () => number = Math.random,
): MetricSchedule {
  return {
    bpm: nowMs + Math.round(3500 + rand() * 4000),
    hrv: nowMs + Math.round(9000 + rand() * 8000),
    stress: nowMs + Math.round(13000 + rand() * 10000),
    resp_rate: nowMs + Math.round(17000 + rand() * 12000),
    bp_sys: nowMs + Math.round(24000 + rand() * 16000),
    bp_dia: nowMs + Math.round(24000 + rand() * 16000),
    spo2: nowMs + Math.round(32000 + rand() * 24000),
    body_temp: nowMs + Math.round(45000 + rand() * 35000),
    heart_rhythm: nowMs + Math.round(26000 + rand() * 18000),
    tremor_score: nowMs + Math.round(22000 + rand() * 18000),
    gait_stability: nowMs + Math.round(25000 + rand() * 20000),
    panic_score: nowMs + Math.round(19000 + rand() * 16000),
    seizure_risk: nowMs + Math.round(48000 + rand() * 35000),
  };
}

export function initialVitals(
  patientId: string,
  mode: Mode,
  nowMs: number,
  rand: () => number = Math.random,
): {
  activity: ActivityState;
  vitals: VitalValues;
} {
  const persona = personaFor(patientId, mode);
  const { activity } = pickNextActivity(null, mode, persona, nowMs, rand);
  const t = targetFor(persona, mode, activity);
  return {
    activity,
    vitals: {
      bpm: Math.round(clamp(t.bpm + (rand() - 0.5) * 4, 48, 122)),
      spo2: Math.round(clamp(t.spo2 + (rand() - 0.5) * 2, 94, 100)),
      hrv: Math.round(clamp(t.hrv + (rand() - 0.5) * 6, 18, 85)),
      stress: Math.round(clamp(t.stress + (rand() - 0.5) * 6, 6, 70)),
      body_temp: round1(clamp(t.body_temp + (rand() - 0.5) * 0.2, 97.0, 99.6)),
      resp_rate: Math.round(clamp(t.resp_rate + (rand() - 0.5) * 2, 11, 25)),
      bp_sys: Math.round(clamp(t.bp_sys + (rand() - 0.5) * 4, 96, 142)),
      bp_dia: Math.round(clamp(t.bp_dia + (rand() - 0.5) * 4, 60, 94)),
      heart_rhythm: Math.round(
        clamp(t.heart_rhythm + (rand() - 0.5) * 3, 76, 99),
      ),
      tremor_score: Math.round(
        clamp(t.tremor_score + (rand() - 0.5) * 3, 1, 34),
      ),
      seizure_risk: Math.round(
        clamp(t.seizure_risk + (rand() - 0.5) * 2, 1, 20),
      ),
      gait_stability: Math.round(
        clamp(t.gait_stability + (rand() - 0.5) * 3, 64, 99),
      ),
      panic_score: Math.round(clamp(t.panic_score + (rand() - 0.5) * 3, 3, 36)),
    },
  };
}

/**
 * Advances vitals smoothly using coupled cardiovascular & autonomic logic:
 * when `schedule` and `nowMs` are passed, each metric only updates on its own
 * realistic physiological timescale (4-8s for BPM, 14-26s for stress, 45-90s for temp)
 * by ±1 unit so the UI gradually increases/decreases rather than refreshing as one.
 */
export function stepVitals(
  prev: VitalValues,
  patientId: string,
  mode: Mode,
  activity: ActivityState,
  rand: () => number = Math.random,
  schedule?: MetricSchedule,
  nowMs = Date.now(),
): VitalValues {
  const persona = personaFor(patientId, mode);
  const t = targetFor(persona, mode, activity);
  const due = (key: keyof VitalValues) => !schedule || nowMs >= schedule[key];

  const bpmWave = Math.round(
    Math.sin(nowMs / 24_000 + hashString(patientId)) * 1.4,
  );
  const bpm = due("bpm")
    ? stepToward(prev.bpm, clamp(t.bpm + bpmWave, 48, 124), 2, 48, 124, rand)
    : prev.bpm;
  const bpmDelta = bpm - persona.baseBpm;

  const hrvTarget = clamp(
    persona.baseHrv - bpmDelta * 0.55 + (activity === "sleeping" ? 8 : 0),
    18,
    86,
  );
  const hrv = due("hrv")
    ? stepToward(prev.hrv, hrvTarget, 2, 18, 86, rand)
    : prev.hrv;

  const stressTarget = clamp(
    persona.baseStress + bpmDelta * 0.8 + (persona.baseHrv - hrv) * 0.35,
    6,
    72,
  );
  const stress = due("stress")
    ? stepToward(prev.stress, stressTarget, 2, 6, 72, rand)
    : prev.stress;

  const respTarget = clamp(persona.baseResp + bpmDelta * 0.14, 11, 25);
  const resp_rate = due("resp_rate")
    ? stepToward(prev.resp_rate, respTarget, 1, 11, 25, rand)
    : prev.resp_rate;

  const bpSysTarget = clamp(
    persona.baseBpSys + bpmDelta * 0.4 + (stress - persona.baseStress) * 0.16,
    96,
    142,
  );
  const bpDiaTarget = clamp(
    persona.baseBpDia + bpmDelta * 0.16 + (stress - persona.baseStress) * 0.08,
    60,
    94,
  );
  const bp_sys = due("bp_sys")
    ? stepToward(prev.bp_sys, bpSysTarget, 1, 96, 142, rand)
    : prev.bp_sys;
  const bp_dia = due("bp_dia")
    ? stepToward(prev.bp_dia, bpDiaTarget, 1, 60, 94, rand)
    : prev.bp_dia;

  const spo2 = due("spo2")
    ? stepToward(prev.spo2, t.spo2, 1, 94, 100, rand)
    : prev.spo2;
  const body_temp = due("body_temp")
    ? stepTempToward(prev.body_temp, t.body_temp, rand)
    : prev.body_temp;

  const rhythmTarget = clamp(
    persona.baseRhythm - Math.max(0, stress - 30) * 0.25 + (hrv >= 40 ? 1 : -1),
    75,
    99,
  );
  const heart_rhythm = due("heart_rhythm")
    ? stepToward(prev.heart_rhythm, rhythmTarget, 1, 75, 99, rand)
    : prev.heart_rhythm;

  const tremorTarget = clamp(t.tremor_score + (stress > 45 ? 2 : 0), 1, 34);
  const tremor_score = due("tremor_score")
    ? stepToward(prev.tremor_score, tremorTarget, 1, 1, 34, rand)
    : prev.tremor_score;

  const gaitTarget = clamp(
    t.gait_stability - Math.max(0, tremor_score - 12) * 0.35,
    64,
    99,
  );
  const gait_stability = due("gait_stability")
    ? stepToward(prev.gait_stability, gaitTarget, 1, 64, 99, rand)
    : prev.gait_stability;

  const panicTarget = clamp(
    persona.basePanic +
      (stress - persona.baseStress) * 0.45 +
      Math.max(0, resp_rate - 18) * 1.4,
    3,
    36,
  );
  const panic_score = due("panic_score")
    ? stepToward(prev.panic_score, panicTarget, 1, 3, 36, rand)
    : prev.panic_score;

  const seizure_risk = due("seizure_risk")
    ? stepToward(prev.seizure_risk, t.seizure_risk, 1, 1, 20, rand)
    : prev.seizure_risk;

  if (schedule) {
    if (nowMs >= schedule.bpm)
      schedule.bpm = nowMs + pickNextIntervalMs(activity, rand);
    if (nowMs >= schedule.hrv)
      schedule.hrv = nowMs + Math.round(10_000 + rand() * 8_000);
    if (nowMs >= schedule.stress)
      schedule.stress = nowMs + Math.round(14_000 + rand() * 12_000);
    if (nowMs >= schedule.resp_rate)
      schedule.resp_rate = nowMs + Math.round(18_000 + rand() * 14_000);
    if (nowMs >= schedule.bp_sys)
      schedule.bp_sys = nowMs + Math.round(26_000 + rand() * 20_000);
    if (nowMs >= schedule.bp_dia)
      schedule.bp_dia = schedule.bp_sys + Math.round((rand() - 0.5) * 4_000);
    if (nowMs >= schedule.spo2)
      schedule.spo2 = nowMs + Math.round(35_000 + rand() * 30_000);
    if (nowMs >= schedule.body_temp)
      schedule.body_temp = nowMs + Math.round(45_000 + rand() * 45_000);
    if (nowMs >= schedule.heart_rhythm)
      schedule.heart_rhythm = nowMs + Math.round(28_000 + rand() * 22_000);
    if (nowMs >= schedule.tremor_score)
      schedule.tremor_score = nowMs + Math.round(24_000 + rand() * 20_000);
    if (nowMs >= schedule.gait_stability)
      schedule.gait_stability = nowMs + Math.round(26_000 + rand() * 22_000);
    if (nowMs >= schedule.panic_score)
      schedule.panic_score = nowMs + Math.round(20_000 + rand() * 18_000);
    if (nowMs >= schedule.seizure_risk)
      schedule.seizure_risk = nowMs + Math.round(50_000 + rand() * 40_000);
  }

  return {
    bpm,
    spo2,
    hrv,
    stress,
    body_temp,
    resp_rate,
    bp_sys,
    bp_dia,
    heart_rhythm,
    tremor_score,
    seizure_risk,
    gait_stability,
    panic_score,
  };
}

export function readingPayload(
  bpm: number,
  activity: ActivityState,
  rand: () => number = Math.random,
) {
  const baseRr = 60000 / Math.max(40, bpm);
  const rr_intervals = Array.from({ length: 5 }, () =>
    Math.round(baseRr + (rand() - 0.5) * 68),
  );
  const moving =
    activity === "brisk_walk"
      ? 1.4
      : activity === "light_activity"
        ? 0.65
        : 0.15;
  const motion = {
    accelX: Number(((rand() - 0.5) * moving).toFixed(3)),
    accelY: Number(((rand() - 0.5) * moving * 0.7).toFixed(3)),
    accelZ: Number((9.75 + (rand() - 0.5) * 0.25).toFixed(3)),
  };
  return {
    bpm,
    voltage: Number((0.82 + rand() * 0.34).toFixed(3)),
    rr_intervals,
    motion,
    is_anomaly: bpm > 105 || bpm < 52,
  };
}

/**
 * Generates realistic 90-day, 30-day, 7-day, 24-hour, and last-hour heart rate history points
 * with circadian curves, day-to-day resting drift, and activity peaks so longitudinal
 * variability algorithms and every Trend chart work across long time ranges.
 */
export function generateHistory(
  patientId: string,
  mode: Mode,
  nowMs: number,
  currentBpm?: number,
): {
  recorded_at: string;
  bpm: number;
  voltage: number;
  rr_intervals: number[];
  motion: Record<string, number>;
  is_anomaly: boolean;
}[] {
  const persona = personaFor(patientId, mode);
  const rand = mulberry32(hashString(`${patientId}:history90`));
  const points: {
    recorded_at: string;
    bpm: number;
    voltage: number;
    rr_intervals: number[];
    motion: Record<string, number>;
    is_anomaly: boolean;
  }[] = [];

  const pushAt = (atMs: number, bpmRaw: number, activity: ActivityState) => {
    const bpm = Math.round(clamp(bpmRaw, 48, 132));
    const p = readingPayload(bpm, activity, rand);
    points.push({ recorded_at: new Date(atMs).toISOString(), ...p });
  };

  const circadian = (atMs: number) => {
    const d = new Date(atMs);
    const h = d.getHours() + d.getMinutes() / 60;
    const dayIndex = Math.floor(atMs / 86_400_000);
    // Gentle multi-day autonomic drift + daily circadian dip + morning/evening activity
    const multiDayDrift =
      3.2 * Math.sin(dayIndex * 0.42 + (hashString(patientId) % 7));
    const wave = -8 * Math.cos(((h - 3.5) / 24) * 2 * Math.PI);
    const walkBump =
      (h >= 7.5 && h <= 8.5) || (h >= 17.5 && h <= 18.7)
        ? 15 * persona.activeTendency
        : 0;
    const stressSpike =
      rand() < 0.045 * (1 + persona.stressTendency) ? 14 + rand() * 14 : 0;
    return (
      persona.baseBpm +
      multiDayDrift +
      wave +
      walkBump +
      stressSpike +
      (rand() - 0.5) * 6
    );
  };

  // Days 90..30 ago: every 8 hours (~180 points)
  for (let m = 90 * 24 * 60; m > 30 * 24 * 60; m -= 480) {
    const at = nowMs - m * 60_000;
    pushAt(at, circadian(at), "resting");
  }
  // Days 30..7 ago: every 3 hours (~184 points)
  for (let m = 30 * 24 * 60; m > 7 * 24 * 60; m -= 180) {
    const at = nowMs - m * 60_000;
    pushAt(at, circadian(at), "light_activity");
  }
  // Days 7..1 ago: every 90 minutes (~96 points)
  for (let m = 7 * 24 * 60; m > 24 * 60; m -= 90) {
    const at = nowMs - m * 60_000;
    pushAt(at, circadian(at), "resting");
  }
  // Last 24h..1h: every 20 minutes (~69 points)
  for (let m = 24 * 60; m > 60; m -= 20) {
    const at = nowMs - m * 60_000;
    pushAt(at, circadian(at), "light_activity");
  }
  // Last 60m..1m: every 2 minutes (~30 points) smoothly converging toward currentBpm
  let smooth = circadian(nowMs - 60 * 60_000);
  const anchor = currentBpm ?? persona.baseBpm;
  for (let m = 60; m >= 2; m -= 2) {
    const at = nowMs - m * 60_000;
    const weight = 1 - m / 60;
    smooth =
      smooth * 0.72 +
      (circadian(at) * (1 - weight) + anchor * weight) * 0.28 +
      (rand() - 0.5) * 2.5;
    pushAt(at, smooth, "resting");
  }
  if (currentBpm != null) {
    pushAt(nowMs - 15_000, currentBpm, "resting");
  }
  return points;
}

const MED_CATALOG: {
  name: string;
  dosage: string;
  time_of_day: string;
  parkinsonOnly?: boolean;
}[] = [
  { name: "Amlodipine", dosage: "5 mg · Once daily", time_of_day: "08:00" },
  {
    name: "Metoprolol Succinate",
    dosage: "25 mg · Morning",
    time_of_day: "08:30",
  },
  { name: "Atorvastatin", dosage: "10 mg · Bedtime", time_of_day: "21:30" },
  {
    name: "Aspirin Low Dose",
    dosage: "75 mg · After lunch",
    time_of_day: "13:30",
  },
  { name: "Losartan", dosage: "50 mg · Morning", time_of_day: "09:00" },
  {
    name: "Magnesium Glycinate",
    dosage: "200 mg · Evening",
    time_of_day: "20:00",
  },
  {
    name: "Levodopa / Carbidopa",
    dosage: "100/25 mg · Twice daily",
    time_of_day: "08:00",
    parkinsonOnly: true,
  },
];

export function buildMedications(patientId: string, mode: Mode) {
  const rand = mulberry32(hashString(`${patientId}:meds`));
  const pool = MED_CATALOG.filter(
    (m) => !m.parkinsonOnly || mode === "parkinson",
  );
  const count = 2 + Math.floor(rand() * 2);
  const chosen: typeof pool = [];
  const copy = [...pool];
  while (chosen.length < count && copy.length) {
    const idx = Math.floor(rand() * copy.length);
    chosen.push(copy.splice(idx, 1)[0]);
  }
  return chosen.map((m) => ({
    name: m.name,
    dosage: m.dosage,
    time_of_day: m.time_of_day,
  }));
}

const CLINICAL_NOTES = [
  "Baseline vitals steady during morning check-in. Patient reports good sleep and normal hydration.",
  "Advised light 15-minute evening walk and gradual posture transitions when standing.",
  "Heart rate variability within expected range; continue regular daily monitoring and medication schedule.",
  "Reviewed weekly blood pressure and resting pulse trend; no intervention changes needed right now.",
  "Patient reminded to keep medical kit charged overnight and reach out on care chat if dizziness recurs.",
];

export function buildClinicalNote(patientId: string, mode: Mode): string {
  const rand = mulberry32(hashString(`${patientId}:note`));
  if (mode === "parkinson") {
    return "Mild tremor fluctuations noted during afternoon movement. Gait remains steady; continue scheduled therapy.";
  }
  return CLINICAL_NOTES[Math.floor(rand() * CLINICAL_NOTES.length)];
}

const RESOLVED_TYPES: AlertType[] = [
  "support_request",
  "panic",
  "parkinson",
  "general",
  "cardiac",
  "seizure",
];
const OPEN_NON_ALARM_TYPES: AlertType[] = [
  "support_request",
  "panic",
  "parkinson",
  "general",
];

export function buildHistoricalAlerts(
  patientId: string,
  nowMs: number,
  includeOneActive = false,
) {
  const rand = mulberry32(hashString(`${patientId}:alerts90`));
  const count = 4 + Math.floor(rand() * 5);
  const rows: {
    type: AlertType;
    status: "active" | "resolved";
    created_at: string;
    resolved_at: string | null;
    timeline: { step: string; at: string }[];
  }[] = [];

  for (let i = 0; i < count; i++) {
    const ageMs = Math.round(
      (1 + rand() * 82) * 86_400_000 + rand() * 43_200_000,
    );
    const createdMs = nowMs - ageMs;
    const resolveMins = 2 + Math.floor(rand() * 14);
    const resolvedMs = Math.min(
      nowMs - 60_000,
      createdMs + resolveMins * 60_000,
    );
    const type = RESOLVED_TYPES[Math.floor(rand() * RESOLVED_TYPES.length)];
    const createdAt = new Date(createdMs).toISOString();
    const resolvedAt = new Date(resolvedMs).toISOString();
    rows.push({
      type,
      status: "resolved",
      created_at: createdAt,
      resolved_at: resolvedAt,
      timeline: [
        { step: "Alert recorded", at: createdAt },
        {
          step: "Care team reviewed",
          at: new Date(createdMs + 60_000).toISOString(),
        },
        { step: "Resolved", at: resolvedAt },
      ],
    });
  }

  if (includeOneActive) {
    const createdAt = new Date(
      nowMs - Math.round((4 + rand() * 14) * 60_000),
    ).toISOString();
    const type =
      OPEN_NON_ALARM_TYPES[Math.floor(rand() * OPEN_NON_ALARM_TYPES.length)];
    rows.push({
      type,
      status: "active",
      created_at: createdAt,
      resolved_at: null,
      timeline: [
        { step: "Alert recorded", at: createdAt },
        { step: "Care team notified", at: createdAt },
      ],
    });
  }
  return rows;
}

const CHAT_THREADS: [string, string][] = [
  [
    "Morning vitals checked in. Feeling comfortable after breakfast.",
    "Glad to hear that. Keep drinking water regularly and let us know if anything changes.",
  ],
  [
    "Went for a short walk outside and felt a bit warm afterward.",
    "That looks normal on your readings. Rest for 10 minutes in a cool room and check in again.",
  ],
  [
    "Should I take my evening tablet before or after dinner?",
    "Take it after dinner with a full glass of water as noted on your care schedule.",
  ],
  [
    "Slept well last night; wrist monitor felt comfortable.",
    "Great. Your overnight heart rate and breathing stayed very steady.",
  ],
];

export function buildStarterChat(patientId: string, nowMs: number) {
  const rand = mulberry32(hashString(`${patientId}:chat`));
  const [patientMsg, replyMsg] =
    CHAT_THREADS[Math.floor(rand() * CHAT_THREADS.length)];
  const firstAt = nowMs - Math.round((35 + rand() * 180) * 60_000);
  const secondAt = firstAt + Math.round((3 + rand() * 8) * 60_000);
  return [
    {
      sender: "patient" as const,
      body: patientMsg,
      created_at: new Date(firstAt).toISOString(),
      read: true,
    },
    {
      sender: "support" as const,
      body: replyMsg,
      created_at: new Date(secondAt).toISOString(),
      read: true,
    },
  ];
}

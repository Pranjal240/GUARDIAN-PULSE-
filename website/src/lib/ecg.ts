// One heartbeat, modelled: the lead-II shape (P, QRS, T) and when each chamber squeezes.
// Shared by the monitor strip and the 3D heart so they move together.

/** Seconds from the start of a beat to the R peak. */
export const R_AT = 0.25

const wave = (t: number, at: number, width: number, height: number) => height * Math.exp(-0.5 * ((t - at) / width) ** 2)
const ease = (a: number, b: number, x: number) => {
  const k = Math.min(1, Math.max(0, (x - a) / (b - a)))
  return k * k * (3 - 2 * k)
}

/**
 * Millivolts at `t` seconds into a beat lasting `rr` seconds.
 * `stLift` 0..1 raises the ST segment, the classic sign of a blocked artery.
 */
export function beatValue(t: number, rr: number, stLift = 0) {
  // the QT interval shortens as the heart speeds up
  const tAt = R_AT + 0.25 * Math.sqrt(rr / 0.85)
  return (
    wave(t, R_AT - 0.17, 0.022, 0.12) +
    wave(t, R_AT - 0.035, 0.009, -0.09) +
    wave(t, R_AT, 0.011, 1) +
    wave(t, R_AT + 0.032, 0.011, -0.22) +
    wave(t, tAt, t < tAt ? 0.055 : 0.035, 0.28) +
    wave(t, tAt + 0.16, 0.025, 0.022) + // the small U wave after T
    stLift * 0.3 * ease(R_AT + 0.035, R_AT + 0.07, t) * (1 - ease(tAt, tAt + 0.12, t))
  )
}

/** How hard the upper and lower chambers are squeezing, 0..1. */
export function contraction(t: number) {
  return {
    atria: ease(R_AT - 0.17, R_AT - 0.09, t) * (1 - ease(R_AT - 0.07, R_AT + 0.03, t)),
    ventricles: ease(R_AT + 0.01, R_AT + 0.1, t) * (1 - ease(R_AT + 0.24, R_AT + 0.45, t)),
  }
}

/** A running heart rhythm whose beat length drifts with breathing, as a real one does. */
export function rhythm(random: () => number = Math.random) {
  const clock = {
    t: 0,
    rr: 0,
    elapsed: 0,
    beats: 0,
    advance(dt: number, bpm: number, { spread = 0.025, breath = 1.6, jitter = 0 } = {}) {
      const nominal = 60 / Math.max(20, bpm)
      if (!clock.rr) clock.rr = nominal
      clock.elapsed += dt
      clock.t += dt
      if (clock.t >= clock.rr) {
        clock.t -= clock.rr
        clock.beats++
        // never shorter than the time the next R wave needs to arrive
        clock.rr = Math.max(R_AT + 0.05, nominal * (1 + spread * Math.sin(clock.elapsed * breath) + (random() - 0.5) * (spread + jitter)))
      }
    },
  }
  return clock
}

export interface SignalInput {
  bpm: number
  /** heart rate variability in milliseconds */
  hrv?: number | null
  /** breaths per minute */
  resp?: number | null
  /** rhythm regularity score, 0..100 */
  regularity?: number | null
  st?: number
}

/**
 * The monitor's signal, one sample at a time: beats that follow the person's heart rate, variability
 * and breathing, the breathing swell on the baseline and beat height, and a little muscle noise.
 */
export function monitorSignal(random: () => number = Math.random) {
  const clock = rhythm(random)
  let previous = 0 // length of the beat before this one, whose T wave may still be running
  return {
    clock,
    /** the sample `dt` seconds later, in millivolts; `beat` marks the peak of an R wave */
    next(dt: number, { bpm, hrv, resp, regularity, st = 0 }: SignalInput) {
      const { t, rr, beats } = clock
      const breath = (2 * Math.PI * (resp || 15)) / 60
      clock.advance(dt, bpm, {
        spread: Math.min(0.09, Math.max(0.008, (((hrv || 42) / 1000) * 0.8 * Math.max(20, bpm)) / 60)),
        breath,
        jitter: (Math.max(0, 70 - (regularity ?? 100)) / 100) * 0.45,
      })
      if (clock.beats !== beats) previous = rr
      const swell = Math.sin(clock.elapsed * breath)
      const heart = beatValue(clock.t, clock.rr, st) + (previous ? beatValue(clock.t + previous, previous, st) : 0)
      return {
        mv: heart * (1 + 0.05 * swell) + 0.022 * swell + 0.006 * Math.sin(clock.elapsed * 0.7) + (random() - 0.5) * 0.012,
        beat: clock.beats === beats && t < R_AT && clock.t >= R_AT,
      }
    },
  }
}


// Rules for heart rate coming from a real ECG monitor. Everything else about a patient stays with the telemetry engine.

/** Stored in `ecg_readings.motion` so these rows are told apart from a medical kit, which takes over every vital. */
export const ECG_MONITOR = 'ecg'
/** After this long without a monitor reading, the heart rate comes from the telemetry engine again. */
export const ECG_FRESH_MS = 15_000
export const ECG_SEND_MS = 5_000

/** The heart rate in a posted reading, or null when it is not a believable one. */
export function postedBpm(body: unknown): number | null {
  const bpm = (body as { bpm?: unknown } | null)?.bpm
  return typeof bpm === 'number' && Number.isInteger(bpm) && bpm >= 30 && bpm <= 220 ? bpm : null
}

// Rules for a connected ECG monitor: it alone supplies the heart signal and heart rate, the engine supplies the other vitals.

/** Stored in `ecg_readings.motion` so these rows are told apart from a medical kit, which takes over every vital. */
export const ECG_MONITOR = 'ecg'
export const ECG_SEND_MS = 5_000
/** After this long without a word from the monitor it counts as disconnected. */
export const ECG_RELEASE_MS = 20_000
/** The last 4 seconds of signal, kept with the newest reading so the care team sees the real trace. */
export const WAVE_POINTS = 500

export interface MonitorPost { bpm: number | null; start: boolean; end: boolean; wave: number[] }

/** Raw samples in one Bluetooth notification, for each packet layout the firmware has used. */
export function packetSamples(packet: DataView): number[] {
  const size = packet.byteLength, samples: number[] = []
  if (size >= 5 && packet.getUint8(0) === 0xc7 && packet.getUint8(1) === 0x7c) {
    // UART frame: two sync bytes and a counter, then 16 bit samples
    for (let at = 3; at + 2 <= size; at += 2) samples.push(packet.getUint16(at))
  } else if (size >= 7) {
    // NPG-Lite block: 7 bytes a sample, a counter then channel 0
    for (let at = 0; at + 7 <= size; at += 7) samples.push(packet.getInt16(at + 1))
  } else if (size >= 2) samples.push(packet.getUint16(0))
  return samples
}

/** The heart rate in a posted reading, or null when it is not a believable one. */
export function postedBpm(value: unknown): number | null {
  return typeof value === 'number' && Number.isInteger(value) && value >= 30 && value <= 220 ? value : null
}

/** What the patient's browser sent, or null when it is not acceptable. */
export function monitorPost(body: unknown): MonitorPost | null {
  if (!body || typeof body !== 'object') return null
  const { bpm = null, start, end, wave = [] } = body as Record<string, unknown>
  if (end === true) return { bpm: null, start: false, end: true, wave: [] }
  if (bpm !== null && postedBpm(bpm) === null) return null
  if (!Array.isArray(wave) || wave.length > WAVE_POINTS || !wave.every((v) => typeof v === 'number' && Math.abs(v) <= 4)) return null
  return { bpm: bpm as number | null, start: start === true, end: false, wave }
}

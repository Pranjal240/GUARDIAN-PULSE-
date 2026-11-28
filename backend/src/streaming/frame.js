/**
 * frame.js — Guardian Pulse Backend
 * Binary ECG frame parser and serializer for 500 Hz streaming.
 * 
 * Frame Format (Little-Endian):
 *   u8  version          = 1
 *   u8  flags            = 0
 *   u16 sampleCount      = 50
 *   u32 bootId           = 32-bit boot cycle identifier
 *   u32 firstSampleIndex = 32-bit monotonic sample sequence counter
 *   sampleCount x u16    = raw 12-bit ADC readings (0..4095)
 */

export const HEADER_SIZE = 12; // bytes
export const PROTOCOL_VERSION = 1;
export const MAX_SAMPLES_PER_FRAME = 250;
export const MAX_FRAME_SIZE = HEADER_SIZE + MAX_SAMPLES_PER_FRAME * 2; // 512 bytes

/**
 * Decodes a binary frame from an ESP32 or client.
 */
export function decodeFrame(buf) {
  const buffer = Buffer.isBuffer(buf) ? buf : Buffer.from(buf);

  if (buffer.length < HEADER_SIZE) {
    throw new Error(`Frame too small: ${buffer.length} bytes (minimum ${HEADER_SIZE})`);
  }

  if (buffer.length > MAX_FRAME_SIZE) {
    throw new Error(`Frame exceeds maximum size: ${buffer.length} > ${MAX_FRAME_SIZE}`);
  }

  const version = buffer.readUInt8(0);
  if (version !== PROTOCOL_VERSION) {
    throw new Error(`Unsupported protocol version: ${version} (expected ${PROTOCOL_VERSION})`);
  }

  const flags = buffer.readUInt8(1);
  const sampleCount = buffer.readUInt16LE(2);

  if (sampleCount === 0 || sampleCount > MAX_SAMPLES_PER_FRAME) {
    throw new Error(`Invalid sample count in frame: ${sampleCount}`);
  }

  const expectedLength = HEADER_SIZE + sampleCount * 2;
  if (buffer.length !== expectedLength) {
    throw new Error(`Frame length mismatch: got ${buffer.length}, expected ${expectedLength}`);
  }

  const bootId = buffer.readUInt32LE(4);
  const firstSampleIndex = buffer.readUInt32LE(8);

  const samples = new Uint16Array(sampleCount);
  for (let i = 0; i < sampleCount; i++) {
    samples[i] = buffer.readUInt16LE(HEADER_SIZE + i * 2);
  }

  return {
    version,
    flags,
    sampleCount,
    bootId,
    firstSampleIndex,
    samples
  };
}

/**
 * Encodes samples into the binary frame format.
 */
export function encodeFrame(options) {
  const {
    version = PROTOCOL_VERSION,
    flags = 0,
    bootId = 1,
    firstSampleIndex = 0,
    samples
  } = options;

  if (!samples || samples.length === 0) {
    throw new Error('encodeFrame requires a non-empty samples array');
  }

  const sampleCount = samples.length;
  const totalLength = HEADER_SIZE + sampleCount * 2;
  const buffer = Buffer.alloc(totalLength);

  buffer.writeUInt8(version, 0);
  buffer.writeUInt8(flags, 1);
  buffer.writeUInt16LE(sampleCount, 2);
  buffer.writeUInt32LE(bootId, 4);
  buffer.writeUInt32LE(firstSampleIndex, 8);

  for (let i = 0; i < sampleCount; i++) {
    buffer.writeUInt16LE(samples[i] & 0x0FFF, HEADER_SIZE + i * 2);
  }

  return buffer;
}

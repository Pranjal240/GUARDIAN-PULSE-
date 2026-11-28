#!/usr/bin/env node
/**
 * fake-device.mjs — Guardian Pulse
 * Synthetic ESP32-S3 hardware simulator for testing ECG streaming over WebSockets.
 * 
 * Streams 112-byte binary frames at 10 fps (50 samples @ 500 Hz every 100 ms).
 * 
 * Usage:
 *   node scripts/fake-device.mjs --deviceId GP-XXXXXXXX --secret <device_secret> [--url ws://localhost:8080/ws/device] [--bpm 75]
 */

import WebSocket from '../backend/node_modules/ws/index.js';
import { encodeFrame } from '../backend/src/streaming/frame.js';

// Parse command line arguments
const args = process.argv.slice(2);
function getArg(name, defaultValue) {
  const idx = args.indexOf(name);
  if (idx !== -1 && idx + 1 < args.length) {
    return args[idx + 1];
  }
  return defaultValue;
}

const deviceId = getArg('--deviceId', 'GP-SIM00001');
const secret = getArg('--secret', 'test-device-secret-12345');
const wsUrl = getArg('--url', 'ws://localhost:8080/ws/device');
const targetBpm = parseInt(getArg('--bpm', '75'), 10);

console.log('======================================================');
console.log('       ⚡ GUARDIAN PULSE — ESP32 HARDWARE SIMULATOR');
console.log('======================================================');
console.log(`Connecting to: ${wsUrl}`);
console.log(`Device ID:     ${deviceId}`);
console.log(`Simulated BPM: ${targetBpm} BPM (500 Hz sample rate)`);
console.log('======================================================\n');

function generateSyntheticEcgSample(sampleIdx, bpm, sampleRate = 500) {
  const samplesPerBeat = (sampleRate * 60) / bpm;
  const phase = (sampleIdx % samplesPerBeat) / samplesPerBeat;

  let v = 0;
  if (phase >= 0.10 && phase < 0.20) {
    v += 0.20 * Math.sin(((phase - 0.10) / 0.10) * Math.PI);
  } else if (phase >= 0.22 && phase < 0.24) {
    v -= 0.15 * Math.sin(((phase - 0.22) / 0.02) * Math.PI);
  } else if (phase >= 0.24 && phase < 0.28) {
    const mid = 0.26;
    const width = 0.02;
    v += 2.0 * (1 - Math.abs(phase - mid) / width);
  } else if (phase >= 0.28 && phase < 0.32) {
    v -= 0.35 * Math.sin(((phase - 0.28) / 0.04) * Math.PI);
  } else if (phase >= 0.40 && phase < 0.60) {
    v += 0.30 * Math.sin(((phase - 0.40) / 0.20) * Math.PI);
  }

  // Slight biological wander
  const wander = 0.05 * Math.sin(sampleIdx / 300);
  const adc = Math.round(2048 + (v + wander) * 800);
  return Math.max(0, Math.min(4095, adc));
}

const ws = new WebSocket(wsUrl, {
  headers: {
    'X-Device-Id': deviceId,
    'Authorization': `Bearer ${secret}`
  }
});

let sampleCounter = 0;
let frameCount = 0;
let streamTimer = null;
const bootId = Math.floor(Math.random() * 0xFFFFFFFF);

ws.on('open', () => {
  console.log('✅ Connected to backend streaming endpoint!');
  console.log('Streaming binary frames (50 samples every 100ms)... Press Ctrl+C to stop.\n');

  // Stream every 100 ms (50 samples per frame @ 500 Hz)
  streamTimer = setInterval(() => {
    if (ws.readyState !== WebSocket.OPEN) return;

    const SAMPLES_PER_FRAME = 50;
    const samples = new Uint16Array(SAMPLES_PER_FRAME);

    for (let i = 0; i < SAMPLES_PER_FRAME; i++) {
      samples[i] = generateSyntheticEcgSample(sampleCounter + i, targetBpm, 500);
    }

    const frameBuffer = encodeFrame({
      version: 1,
      flags: 0,
      bootId,
      firstSampleIndex: sampleCounter,
      samples
    });

    ws.send(frameBuffer, { binary: true });

    sampleCounter += SAMPLES_PER_FRAME;
    frameCount++;

    if (frameCount % 10 === 0) {
      process.stdout.write(`\r[STREAMING] Frames: ${frameCount} | Samples: ${sampleCounter} | Heart Rate: ~${targetBpm} BPM `);
    }
  }, 100);
});

ws.on('message', (msg) => {
  try {
    const data = JSON.parse(msg.toString());
    console.log(`\n[BACKEND MESSAGE]:`, data);
  } catch {}
});

ws.on('error', (err) => {
  console.error('\n❌ WebSocket error:', err.message);
});

ws.on('close', (code, reason) => {
  clearInterval(streamTimer);
  console.log(`\n🛑 Connection closed (Code: ${code}, Reason: ${reason.toString()})`);
});

/**
 * relay.js — Guardian Pulse Backend
 * Real-time multiplexing between ESP32 devices and authenticated dashboard viewers.
 * Enforces rate limiting, frame validation, 3-second offline timeouts, and QRS processing.
 */

import { decodeFrame } from './frame.js';
import { ECGProcessor } from '../ecg-core/processor.ts';

export class StreamingRelay {
  constructor() {
    this.devices = new Map(); // deviceId -> DeviceSession
    this.viewers = new Map(); // deviceId -> Set<ws>

    // 500ms watchdog interval checking for device silence (>3s = offline)
    this.watchdogTimer = setInterval(() => this.checkHeartbeats(), 500);
    this.watchdogTimer.unref();
  }

  /**
   * Registers a connected ESP32 hardware device socket.
   */
  addDevice(deviceId, ws) {
    // If device was already connected, close old socket
    if (this.devices.has(deviceId)) {
      const old = this.devices.get(deviceId);
      try { old.ws.close(1008, 'Superseded by new device connection'); } catch {}
    }

    const session = {
      deviceId,
      ws,
      online: true,
      lastFrameTime: Date.now(),
      lastBootId: null,
      expectedNextIndex: null,
      framesInWindow: 0,
      windowStart: Date.now(),
      processor: new ECGProcessor({ sampleRate: 500 })
    };

    this.devices.set(deviceId, session);

    // Notify connected viewers that device is online
    this.broadcastToViewers(deviceId, {
      type: 'STATUS',
      online: true,
      deviceId
    });

    return session;
  }

  /**
   * Removes an ESP32 device when disconnected.
   */
  removeDevice(deviceId) {
    if (this.devices.has(deviceId)) {
      this.devices.delete(deviceId);
      this.broadcastToViewers(deviceId, {
        type: 'STATUS',
        online: false,
        deviceId
      });
    }
  }

  /**
   * Registers an authenticated dashboard viewer socket for a device.
   */
  addViewer(deviceId, ws) {
    if (!this.viewers.has(deviceId)) {
      this.viewers.set(deviceId, new Set());
    }
    this.viewers.get(deviceId).add(ws);

    // Send immediate initial status to the new viewer
    const isOnline = this.isDeviceOnline(deviceId);
    ws.send(JSON.stringify({
      type: 'STATUS',
      online: isOnline,
      deviceId
    }));
  }

  /**
   * Removes a dashboard viewer socket.
   */
  removeViewer(deviceId, ws) {
    const set = this.viewers.get(deviceId);
    if (set) {
      set.delete(ws);
      if (set.size === 0) {
        this.viewers.delete(deviceId);
      }
    }
  }

  /**
   * Checks if a device has streamed a frame within the last 3000 ms.
   */
  isDeviceOnline(deviceId) {
    const session = this.devices.get(deviceId);
    if (!session) return false;
    return (Date.now() - session.lastFrameTime) <= 3000;
  }

  /**
   * Ingests and processes an incoming binary frame from an ESP32.
   */
  handleDeviceFrame(deviceId, binaryBuffer) {
    const session = this.devices.get(deviceId);
    if (!session) return;

    const now = Date.now();

    // 1. Rate Limiting: Max 15 frames per second (nominal 10 fps at 500Hz/50 samples)
    if (now - session.windowStart > 1000) {
      session.windowStart = now;
      session.framesInWindow = 0;
    }
    session.framesInWindow++;

    if (session.framesInWindow > 15) {
      // Flooding detected: drop frame or disconnect
      return;
    }

    // 2. Decode & validate binary frame format
    let frame;
    try {
      frame = decodeFrame(binaryBuffer);
    } catch (err) {
      // Malformed frame: ignore or disconnect
      return;
    }

    const wasOnline = session.online;
    session.lastFrameTime = now;
    session.online = true;

    if (!wasOnline) {
      this.broadcastToViewers(deviceId, {
        type: 'STATUS',
        online: true,
        deviceId
      });
    }

    // 3. Gap & Boot Cycle Detection
    if (session.lastBootId !== frame.bootId) {
      // New boot: reset filters and detector
      session.processor.reset();
      session.lastBootId = frame.bootId;
      session.expectedNextIndex = frame.firstSampleIndex + frame.sampleCount;
    } else if (session.expectedNextIndex !== null) {
      const gap = frame.firstSampleIndex - session.expectedNextIndex;
      if (gap > 500) {
        // Gap > 1 second (500 samples): reset processing; never invent samples
        session.processor.reset();
      }
      session.expectedNextIndex = frame.firstSampleIndex + frame.sampleCount;
    } else {
      session.expectedNextIndex = frame.firstSampleIndex + frame.sampleCount;
    }

    // 4. Run real-time Pan-Tompkins processing on each sample in the frame
    let latestBpm = null;
    let signalGood = true;
    let hasRPeak = false;
    let isInverted = false;

    const processedSamples = new Array(frame.sampleCount);
    for (let i = 0; i < frame.sampleCount; i++) {
      const out = session.processor.processSample(frame.samples[i]);
      processedSamples[i] = {
        filtered: Math.round(out.filtered * 1000) / 1000,
        isRPeak: out.isRPeak
      };
      if (out.isRPeak) hasRPeak = true;
      if (out.bpm !== null) latestBpm = out.bpm;
      signalGood = out.signalGood;
      if (out.isInverted !== undefined) isInverted = out.isInverted;
    }

    // 5. Relay processed data payload to connected viewers
    this.broadcastToViewers(deviceId, {
      type: 'ECG_FRAME',
      deviceId,
      firstSampleIndex: frame.firstSampleIndex,
      sampleCount: frame.sampleCount,
      samples: Array.from(frame.samples), // Raw ADC 0..4095
      filtered: processedSamples.map(s => s.filtered),
      bpm: latestBpm,
      signalGood,
      hasRPeak,
      isInverted,
      timestamp: now
    });
  }

  /**
   * Broadcasts a JSON message to all viewers listening to a specific device.
   */
  broadcastToViewers(deviceId, data) {
    const viewerSet = this.viewers.get(deviceId);
    if (!viewerSet || viewerSet.size === 0) return;

    const payload = JSON.stringify(data);
    for (const ws of viewerSet) {
      if (ws.readyState === 1 /* OPEN */) {
        ws.send(payload);
      }
    }
  }

  /**
   * Heartbeat checker: flags devices as offline if no frame received for 3s.
   */
  checkHeartbeats() {
    const now = Date.now();
    for (const [deviceId, session] of this.devices) {
      if (session.online && (now - session.lastFrameTime > 3000)) {
        session.online = false;
        this.broadcastToViewers(deviceId, {
          type: 'STATUS',
          online: false,
          deviceId
        });
      }
    }
  }

  destroy() {
    clearInterval(this.watchdogTimer);
  }
}

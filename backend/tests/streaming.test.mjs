import { describe, it, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { encodeFrame, decodeFrame, HEADER_SIZE } from '../src/streaming/frame.js';
import { issueTicket, consumeTicket } from '../src/streaming/ticket.js';
import { StreamingRelay } from '../src/streaming/relay.js';

describe('Phase 3 — Streaming Protocol, Framing & Relay', () => {
  describe('Binary Frame Encoding & Decoding (112-byte packets)', () => {
    it('encodes and decodes 50-sample 500Hz frames accurately', () => {
      const samples = new Uint16Array(50);
      for (let i = 0; i < 50; i++) {
        samples[i] = 2048 + i * 10;
      }

      const encoded = encodeFrame({
        version: 1,
        flags: 0,
        bootId: 0xDEADBEEF,
        firstSampleIndex: 500,
        samples
      });

      // 12 bytes header + 50 * 2 bytes samples = 112 bytes
      assert.equal(encoded.length, 112);

      const decoded = decodeFrame(encoded);
      assert.equal(decoded.version, 1);
      assert.equal(decoded.flags, 0);
      assert.equal(decoded.sampleCount, 50);
      assert.equal(decoded.bootId, 0xDEADBEEF);
      assert.equal(decoded.firstSampleIndex, 500);
      assert.equal(decoded.samples.length, 50);
      assert.equal(decoded.samples[0], 2048);
      assert.equal(decoded.samples[49], 2048 + 490);
    });

    it('rejects frames with unsupported version', () => {
      const buf = Buffer.alloc(112);
      buf.writeUInt8(2, 0); // version = 2
      buf.writeUInt16LE(50, 2);

      assert.throws(
        () => decodeFrame(buf),
        /Unsupported protocol version: 2/
      );
    });

    it('rejects truncated frames or length mismatches', () => {
      const buf = Buffer.alloc(60); // Expected 112
      buf.writeUInt8(1, 0);
      buf.writeUInt16LE(50, 2);

      assert.throws(
        () => decodeFrame(buf),
        /Frame length mismatch/
      );
    });

    it('rejects oversized sample count (>250)', () => {
      const buf = Buffer.alloc(12);
      buf.writeUInt8(1, 0);
      buf.writeUInt16LE(300, 2); // 300 samples > 250 limit

      assert.throws(
        () => decodeFrame(buf),
        /Invalid sample count/
      );
    });
  });

  describe('Single-Use Viewer Tickets (30s TTL)', () => {
    it('issues ticket and consumes it once only', () => {
      const userId = 'user_patient_99';
      const deviceId = 'GP-TEST9999';

      const result = issueTicket(userId, deviceId, 30000);
      assert.ok(result.ticket.length >= 32);
      assert.equal(result.deviceId, deviceId);

      // First consumption must succeed
      const firstConsume = consumeTicket(result.ticket);
      assert.equal(firstConsume.userId, userId);
      assert.equal(firstConsume.deviceId, deviceId);

      // Second consumption must be denied (single-use guarantee)
      const secondConsume = consumeTicket(result.ticket);
      assert.equal(secondConsume, null, 'Ticket must be consumed only once');
    });

    it('rejects expired tickets', () => {
      // Issue ticket with 0 ms TTL
      const { ticket } = issueTicket('user_expired', 'GP-EXP0000', -100);
      assert.equal(consumeTicket(ticket), null, 'Expired ticket must be rejected');
    });
  });

  describe('Streaming Relay & Multi-Viewer Multiplexing', () => {
    let relay;

    beforeEach(() => {
      relay = new StreamingRelay();
    });

    it('relays frames only to viewers bound to that specific device', () => {
      const devA = 'GP-DEVA0001';
      const devB = 'GP-DEVB0002';

      const messagesA = [];
      const messagesB = [];

      // Mock WebSockets
      const mockViewerA = {
        readyState: 1,
        send: (msg) => messagesA.push(JSON.parse(msg))
      };
      const mockViewerB = {
        readyState: 1,
        send: (msg) => messagesB.push(JSON.parse(msg))
      };

      const mockDeviceA = {
        readyState: 1,
        send: () => {}
      };

      relay.addDevice(devA, mockDeviceA);
      relay.addViewer(devA, mockViewerA);
      relay.addViewer(devB, mockViewerB);

      // Ingest frame for Device A
      const frameA = encodeFrame({
        version: 1,
        flags: 0,
        bootId: 100,
        firstSampleIndex: 0,
        samples: new Uint16Array(50).fill(2048)
      });

      relay.handleDeviceFrame(devA, frameA);

      // Viewer A must have received the ECG_FRAME message
      const frameMsgA = messagesA.find(m => m.type === 'ECG_FRAME');
      assert.ok(frameMsgA !== undefined, 'Viewer A must receive ECG_FRAME');
      assert.equal(frameMsgA.deviceId, devA);
      assert.equal(frameMsgA.sampleCount, 50);

      // Viewer B must NOT have received Device A frames
      const frameMsgB = messagesB.find(m => m.type === 'ECG_FRAME');
      assert.equal(frameMsgB, undefined, 'Viewer B must not receive Device A data');

      relay.destroy();
    });

    it('detects 3-second offline timeout when device stops streaming', async () => {
      const dev = 'GP-TIMEOUT1';
      const messages = [];
      const mockViewer = {
        readyState: 1,
        send: (msg) => messages.push(JSON.parse(msg))
      };
      const mockDevice = {
        readyState: 1,
        send: () => {}
      };

      relay.addDevice(dev, mockDevice);
      relay.addViewer(dev, mockViewer);

      assert.equal(relay.isDeviceOnline(dev), true);

      // Simulate 3500ms elapsing without a frame
      const session = relay.devices.get(dev);
      session.lastFrameTime = Date.now() - 3500;

      // Trigger heartbeat check
      relay.checkHeartbeats();

      assert.equal(relay.isDeviceOnline(dev), false);
      const offlineMsg = messages.find(m => m.type === 'STATUS' && m.online === false);
      assert.ok(offlineMsg !== undefined, 'Must broadcast offline status to viewer');

      relay.destroy();
    });
  });
});

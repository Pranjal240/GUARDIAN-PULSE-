/**
 * server.js — Guardian Pulse Backend
 * HTTP server + WebSocket Server for Railway deployment.
 */

import http from 'node:http';
import { WebSocketServer } from 'ws';
import { getCorsHeaders, isOriginAllowed, getAllowedOrigins } from './cors.js';
import { verifyClerkJWT, extractBearerToken, isValidDeviceId } from './auth.js';
import { initDatabase, verifyDeviceSecret, getDeviceByOwner } from './db.js';
import { handleClaimDevice, handleGetMyDevice, handleUnpairDevice } from './routes/device.js';
import { StreamingRelay } from './streaming/relay.js';
import { issueTicket, consumeTicket } from './streaming/ticket.js';

const PORT = process.env.PORT || 8080;
const ALLOWED_ORIGINS = process.env.ALLOWED_ORIGINS;

/**
 * Helper to respond with JSON + CORS
 */
export function sendJson(res, statusCode, data, reqOrigin) {
  const cors = getCorsHeaders(reqOrigin, ALLOWED_ORIGINS);
  res.writeHead(statusCode, {
    'Content-Type': 'application/json',
    ...cors
  });
  res.end(JSON.stringify(data));
}

// ─── HTTP Server & WebSocket Factory ──────────────────────────────────────────
export function createServer(options = {}) {
  const db = options.db || initDatabase(options.dbPath);
  const relay = options.relay || new StreamingRelay();

  function closeSocketsForDevice(deviceId) {
    relay.removeDevice(deviceId);
    const viewers = relay.viewers.get(deviceId);
    if (viewers) {
      for (const ws of viewers) {
        try { ws.close(1008, 'Device unpaired'); } catch {}
      }
      relay.viewers.delete(deviceId);
    }
  }

  const server = http.createServer(async (req, res) => {
    const origin = req.headers.origin;
    const cors = getCorsHeaders(origin, ALLOWED_ORIGINS);

    // 1. CORS Preflight
    if (req.method === 'OPTIONS') {
      res.writeHead(204, cors);
      return res.end();
    }

    const url = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
    const pathname = url.pathname;

    try {
      // ── GET /health ── (Railway Health Check)
      if (req.method === 'GET' && pathname === '/health') {
        return sendJson(res, 200, {
          status: 'healthy',
          service: 'guardian-pulse-backend',
          timestamp: new Date().toISOString()
        }, origin);
      }

      // ── GET /api/me ── (Protected endpoint: test Clerk JWT)
      if (req.method === 'GET' && pathname === '/api/me') {
        const token = extractBearerToken(req.headers.authorization);
        if (!token) {
          return sendJson(res, 401, { success: false, error: 'Missing Bearer token' }, origin);
        }

        const auth = await verifyClerkJWT(token);
        return sendJson(res, 200, {
          success: true,
          userId: auth.userId,
          message: 'Authenticated successfully'
        }, origin);
      }

      // ── Device Pairing Endpoints ──
      if (pathname === '/api/device/claim' && req.method === 'POST') {
        return await handleClaimDevice(req, res, sendJson, origin, db);
      }

      if (pathname === '/api/device/me' && req.method === 'GET') {
        return await handleGetMyDevice(req, res, sendJson, origin, db);
      }

      if (pathname === '/api/device/me' && req.method === 'DELETE') {
        return await handleUnpairDevice(req, res, sendJson, origin, db, closeSocketsForDevice);
      }

      // ── POST /api/ecg/ticket ── (Issues 30s single-use viewer ticket bound to user's device)
      if (pathname === '/api/ecg/ticket' && req.method === 'POST') {
        const token = extractBearerToken(req.headers.authorization);
        if (!token) {
          return sendJson(res, 401, { success: false, error: 'Unauthorized: missing token' }, origin);
        }

        const auth = await verifyClerkJWT(token);
        const device = getDeviceByOwner(auth.userId, db);
        if (!device) {
          return sendJson(res, 400, { success: false, error: 'No device paired to account' }, origin);
        }

        const ticketResult = issueTicket(auth.userId, device.deviceId, 30000);
        return sendJson(res, 200, {
          success: true,
          ticket: ticketResult.ticket,
          deviceId: ticketResult.deviceId,
          expiresAt: ticketResult.expiresAt
        }, origin);
      }

      // ── Route not found ──
      return sendJson(res, 404, { success: false, error: 'Not found' }, origin);
    } catch (err) {
      const isAuthError = err.message.toLowerCase().includes('jwt') || err.message.toLowerCase().includes('auth');
      return sendJson(res, isAuthError ? 401 : 500, {
        success: false,
        error: err.message
      }, origin);
    }
  });

  // ── WebSocket Server Setup ──────────────────────────────────────────────────
  const wss = new WebSocketServer({ noServer: true });

  server.on('upgrade', async (req, socket, head) => {
    const url = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
    const pathname = url.pathname;
    const origin = req.headers.origin;

    // Check origins for browser clients
    if (origin && !isOriginAllowed(origin, getAllowedOrigins(ALLOWED_ORIGINS))) {
      socket.write('HTTP/1.1 403 Forbidden\r\n\r\n');
      socket.destroy();
      return;
    }

    // ── ESP32 Hardware Device WebSocket (GET /ws/device) ──
    if (pathname === '/ws/device') {
      const deviceId = req.headers['x-device-id'];
      const secret = extractBearerToken(req.headers.authorization);

      if (!isValidDeviceId(deviceId) || !secret) {
        socket.write('HTTP/1.1 401 Unauthorized\r\n\r\n');
        socket.destroy();
        return;
      }

      // Validate device secret against database hash
      const isValidSecret = verifyDeviceSecret(deviceId, secret, db);
      if (!isValidSecret) {
        socket.write('HTTP/1.1 401 Unauthorized\r\n\r\n');
        socket.destroy();
        return;
      }

      wss.handleUpgrade(req, socket, head, (ws) => {
        ws.isDevice = true;
        ws.deviceId = deviceId;
        relay.addDevice(deviceId, ws);

        ws.on('message', (data, isBinary) => {
          if (isBinary || Buffer.isBuffer(data)) {
            relay.handleDeviceFrame(deviceId, data);
          }
        });

        ws.on('close', () => {
          relay.removeDevice(deviceId);
        });

        wss.emit('connection', ws, req);
      });
      return;
    }

    // ── Browser Live Dashboard WebSocket (GET /ws/live?ticket=...) ──
    if (pathname === '/ws/live') {
      const ticket = url.searchParams.get('ticket');
      if (!ticket) {
        socket.write('HTTP/1.1 401 Unauthorized\r\n\r\n');
        socket.destroy();
        return;
      }

      const ticketData = consumeTicket(ticket);
      if (!ticketData) {
        socket.write('HTTP/1.1 401 Unauthorized\r\n\r\n');
        socket.destroy();
        return;
      }

      wss.handleUpgrade(req, socket, head, (ws) => {
        ws.isViewer = true;
        ws.userId = ticketData.userId;
        ws.deviceId = ticketData.deviceId;

        relay.addViewer(ticketData.deviceId, ws);

        ws.on('close', () => {
          relay.removeViewer(ticketData.deviceId, ws);
        });

        wss.emit('connection', ws, req);
      });
      return;
    }

    // Unknown WebSocket endpoint
    socket.write('HTTP/1.1 404 Not Found\r\n\r\n');
    socket.destroy();
  });

  return { server, wss, db, relay };
}

// Start standalone if executed directly
if (import.meta.url === `file://${process.argv[1]}`) {
  const { server } = createServer();
  server.listen(PORT, () => {
    console.log(`[Guardian Pulse Backend] Listening on port ${PORT}`);
  });
}

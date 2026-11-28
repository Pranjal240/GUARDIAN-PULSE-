/**
 * server.js — Guardian Pulse Backend
 * HTTP server + WebSocket Server for Railway deployment.
 */

import http from 'node:http';
import { WebSocketServer } from 'ws';
import { getCorsHeaders, isOriginAllowed, getAllowedOrigins } from './cors.js';
import { verifyClerkJWT, extractBearerToken, isValidDeviceId } from './auth.js';

const PORT = process.env.PORT || 8080;
const ALLOWED_ORIGINS = process.env.ALLOWED_ORIGINS;

/**
 * Helper to respond with JSON + CORS
 */
function sendJson(res, statusCode, data, reqOrigin) {
  const cors = getCorsHeaders(reqOrigin, ALLOWED_ORIGINS);
  res.writeHead(statusCode, {
    'Content-Type': 'application/json',
    ...cors
  });
  res.end(JSON.stringify(data));
}

// ─── HTTP Server ───────────────────────────────────────────────────────────────
export function createServer() {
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

    // ── ESP32 Hardware Device WebSocket ──
    if (pathname === '/ws/device') {
      const deviceId = req.headers['x-device-id'];
      const secret = extractBearerToken(req.headers.authorization);

      if (!isValidDeviceId(deviceId) || !secret) {
        socket.write('HTTP/1.1 401 Unauthorized\r\n\r\n');
        socket.destroy();
        return;
      }

      wss.handleUpgrade(req, socket, head, (ws) => {
        ws.isDevice = true;
        ws.deviceId = deviceId;
        wss.emit('connection', ws, req);
      });
      return;
    }

    // ── Browser Live Dashboard WebSocket ──
    if (pathname === '/ws/live') {
      const ticket = url.searchParams.get('ticket');
      const token = extractBearerToken(req.headers.authorization) || ticket;

      if (!token) {
        socket.write('HTTP/1.1 401 Unauthorized\r\n\r\n');
        socket.destroy();
        return;
      }

      try {
        const auth = await verifyClerkJWT(token);
        wss.handleUpgrade(req, socket, head, (ws) => {
          ws.isViewer = true;
          ws.userId = auth.userId;
          wss.emit('connection', ws, req);
        });
      } catch (err) {
        socket.write('HTTP/1.1 401 Unauthorized\r\n\r\n');
        socket.destroy();
      }
      return;
    }

    // Unknown WebSocket endpoint
    socket.write('HTTP/1.1 404 Not Found\r\n\r\n');
    socket.destroy();
  });

  wss.on('connection', (ws) => {
    if (ws.isDevice) {
      ws.send(JSON.stringify({ type: 'ACK_CONNECTED', deviceId: ws.deviceId }));
    } else if (ws.isViewer) {
      ws.send(JSON.stringify({ type: 'ACK_CONNECTED', userId: ws.userId }));
    }
  });

  return { server, wss };
}

// Start standalone if executed directly
if (import.meta.url === `file://${process.argv[1]}`) {
  const { server } = createServer();
  server.listen(PORT, () => {
    console.log(`[Guardian Pulse Backend] Listening on port ${PORT}`);
  });
}

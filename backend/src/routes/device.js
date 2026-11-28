/**
 * device.js — Guardian Pulse Backend
 * REST API handlers for device pairing and status queries.
 */

import { verifyClerkJWT, extractBearerToken } from '../auth.js';
import { claimDevice, getDeviceByOwner, unpairDevice } from '../db.js';

// Simple in-memory sliding window rate limiter for pairing attempts
const claimAttempts = new Map(); // ip_or_user -> { count, resetTime }

function isRateLimited(key, maxAttempts = 5, windowMs = 60000) {
  const now = Date.now();
  const entry = claimAttempts.get(key);

  if (!entry || now > entry.resetTime) {
    claimAttempts.set(key, { count: 1, resetTime: now + windowMs });
    return false;
  }

  if (entry.count >= maxAttempts) {
    return true;
  }

  entry.count++;
  return false;
}

/**
 * Handles POST /api/device/claim
 */
export async function handleClaimDevice(req, res, sendJson, origin, db) {
  const token = extractBearerToken(req.headers.authorization);
  if (!token) {
    return sendJson(res, 401, { success: false, error: 'Unauthorized: missing token' }, origin);
  }

  const auth = await verifyClerkJWT(token);
  const userId = auth.userId;

  // Rate limit by userId
  if (isRateLimited(`claim_${userId}`)) {
    return sendJson(res, 429, { success: false, error: 'Too many claim attempts. Please wait 1 minute.' }, origin);
  }

  // Parse body
  let body = '';
  for await (const chunk of req) {
    body += chunk;
  }

  let data;
  try {
    data = JSON.parse(body || '{}');
  } catch {
    return sendJson(res, 400, { success: false, error: 'Invalid JSON body' }, origin);
  }

  const { deviceId, claimCode } = data;
  if (!deviceId || !claimCode) {
    return sendJson(res, 400, { success: false, error: 'Missing deviceId or claimCode' }, origin);
  }

  try {
    const result = claimDevice(deviceId, claimCode, userId, db);
    return sendJson(res, 200, {
      success: true,
      deviceId: result.deviceId,
      claimedAt: result.claimedAt,
      message: 'Device paired successfully'
    }, origin);
  } catch (err) {
    const isConstraint = err.message.includes('already has a paired device');
    return sendJson(res, 400, {
      success: false,
      error: err.message
    }, origin);
  }
}

/**
 * Handles GET /api/device/me
 */
export async function handleGetMyDevice(req, res, sendJson, origin, db) {
  const token = extractBearerToken(req.headers.authorization);
  if (!token) {
    return sendJson(res, 401, { success: false, error: 'Unauthorized: missing token' }, origin);
  }

  const auth = await verifyClerkJWT(token);
  const device = getDeviceByOwner(auth.userId, db);

  if (!device) {
    return sendJson(res, 200, {
      success: true,
      paired: false,
      device: null
    }, origin);
  }

  return sendJson(res, 200, {
    success: true,
    paired: true,
    device: {
      deviceId: device.deviceId,
      claimedAt: device.claimedAt,
      lastSeen: device.lastSeen
    }
  }, origin);
}

/**
 * Handles DELETE /api/device/me
 */
export async function handleUnpairDevice(req, res, sendJson, origin, db, closeSocketsForDevice) {
  const token = extractBearerToken(req.headers.authorization);
  if (!token) {
    return sendJson(res, 401, { success: false, error: 'Unauthorized: missing token' }, origin);
  }

  const auth = await verifyClerkJWT(token);
  try {
    const result = unpairDevice(auth.userId, db);

    // If callback provided, immediately close active sockets for this device
    if (typeof closeSocketsForDevice === 'function') {
      closeSocketsForDevice(result.deviceId);
    }

    return sendJson(res, 200, {
      success: true,
      deviceId: result.deviceId,
      message: 'Device unpaired successfully'
    }, origin);
  } catch (err) {
    return sendJson(res, 400, {
      success: false,
      error: err.message
    }, origin);
  }
}

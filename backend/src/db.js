/**
 * db.js — Guardian Pulse Backend
 * SQLite Device Registry with 1:1 user-to-device atomic constraints.
 */

import { DatabaseSync } from 'node:sqlite';
import { createHash, randomBytes } from 'node:crypto';
import path from 'node:path';

let dbInstance = null;

export function sha256(data) {
  return createHash('sha256').update(data).digest('hex');
}

export function generateClaimCode() {
  // Format: 8-char uppercase alphanumeric: XXXX-XXXX
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let code = '';
  const bytes = randomBytes(8);
  for (let i = 0; i < 8; i++) {
    if (i === 4) code += '-';
    code += chars[bytes[i] % chars.length];
  }
  return code;
}

export function initDatabase(dbPath = process.env.DATABASE_PATH || 'devices.db') {
  if (dbInstance && dbPath !== ':memory:') {
    return dbInstance;
  }

  const db = new DatabaseSync(dbPath);

  // Enable WAL mode for high concurrency
  if (dbPath !== ':memory:') {
    db.exec('PRAGMA journal_mode = WAL;');
  }

  // Create devices table with strict 1:1 constraints
  db.exec(`
    CREATE TABLE IF NOT EXISTS devices (
      device_id TEXT PRIMARY KEY,
      secret_hash TEXT NOT NULL,
      claim_hash TEXT,
      owner_user_id TEXT UNIQUE,
      created_at TEXT NOT NULL,
      claimed_at TEXT,
      revoked_at TEXT,
      last_seen TEXT
    );

    CREATE UNIQUE INDEX IF NOT EXISTS idx_devices_owner 
      ON devices(owner_user_id) 
      WHERE owner_user_id IS NOT NULL;
  `);

  dbInstance = db;
  seedDefaultDevices(db);
  return db;
}

/**
 * Seeds a default test device if the database is newly created.
 */
export function seedDefaultDevices(db = initDatabase()) {
  const seedDeviceId = process.env.SEED_DEVICE_ID || 'GP-PND08PYD';
  const seedSecret = process.env.SEED_DEVICE_SECRET || '138ccc72b95774d8aaecfae81c0217bb23258a34d661fd302eb1d607e4dbf8a3';
  const seedClaimCode = process.env.SEED_CLAIM_CODE || 'FZR9-2LZL';

  try {
    const existing = db.prepare('SELECT device_id FROM devices WHERE device_id = ?').get(seedDeviceId);
    if (!existing) {
      const secretHash = sha256(seedSecret);
      const claimHash = sha256(seedClaimCode);
      const now = new Date().toISOString();
      db.prepare(`
        INSERT INTO devices (device_id, secret_hash, claim_hash, created_at)
        VALUES (?, ?, ?, ?)
      `).run(seedDeviceId, secretHash, claimHash, now);
      console.log(`[Database] Seeded default device: ${seedDeviceId}`);
    }
  } catch (err) {
    // Avoid crashing on duplicate in test runs
  }
}

/**
 * Registers a provisioned device in the database.
 */
export function registerDevice(deviceId, secretHash, claimHash, db = initDatabase()) {
  const stmt = db.prepare(`
    INSERT INTO devices (device_id, secret_hash, claim_hash, created_at)
    VALUES (?, ?, ?, ?)
  `);

  const now = new Date().toISOString();
  stmt.run(deviceId, secretHash, claimHash, now);
  return { deviceId, secretHash, claimHash, createdAt: now };
}

/**
 * Atomically claims a device for an authenticated user.
 * Enforces 1:1 pairing constraints.
 */
export function claimDevice(deviceId, claimCode, userId, db = initDatabase()) {
  if (!deviceId || !claimCode || !userId) {
    throw new Error('Invalid device ID or claim code');
  }

  // 1. Check if user already owns an active device
  const checkUserStmt = db.prepare(`
    SELECT device_id FROM devices 
    WHERE owner_user_id = ? AND revoked_at IS NULL
  `);
  const existingDevice = checkUserStmt.get(userId);
  if (existingDevice) {
    throw new Error('User already has a paired device');
  }

  // 2. Hash the claim code
  const codeHash = sha256(claimCode.trim());

  // 3. Atomic update: claim only if device exists, claim code matches, and not claimed yet
  const now = new Date().toISOString();
  const updateStmt = db.prepare(`
    UPDATE devices 
    SET owner_user_id = ?, claimed_at = ?, claim_hash = NULL 
    WHERE device_id = ? 
      AND claim_hash = ? 
      AND owner_user_id IS NULL 
      AND revoked_at IS NULL
  `);

  const result = updateStmt.run(userId, now, deviceId, codeHash);
  if (result.changes === 0) {
    // Return same generic error to prevent brute-force device enumeration
    throw new Error('Invalid device ID or claim code');
  }

  return {
    success: true,
    deviceId,
    claimedAt: now
  };
}

/**
 * Retrieves the device paired to a specific user.
 */
export function getDeviceByOwner(userId, db = initDatabase()) {
  const stmt = db.prepare(`
    SELECT device_id, claimed_at, last_seen 
    FROM devices 
    WHERE owner_user_id = ? AND revoked_at IS NULL
  `);
  const device = stmt.get(userId);
  if (!device) return null;
  return {
    deviceId: device.device_id,
    claimedAt: device.claimed_at,
    lastSeen: device.last_seen
  };
}

/**
 * Retrieves a device by its deviceId.
 */
export function getDeviceById(deviceId, db = initDatabase()) {
  const stmt = db.prepare(`
    SELECT device_id, owner_user_id, secret_hash, claim_hash, claimed_at, revoked_at, last_seen 
    FROM devices 
    WHERE device_id = ?
  `);
  return stmt.get(deviceId) || null;
}

/**
 * Unpairs a device owned by the specified user.
 * Generates a new one-time claim code for re-pairing.
 */
export function unpairDevice(userId, db = initDatabase()) {
  const existing = getDeviceByOwner(userId, db);
  if (!existing) {
    throw new Error('No device currently paired to this account');
  }

  const newClaimCode = generateClaimCode();
  const newClaimHash = sha256(newClaimCode);

  const stmt = db.prepare(`
    UPDATE devices 
    SET owner_user_id = NULL, claimed_at = NULL, claim_hash = ? 
    WHERE device_id = ? AND owner_user_id = ?
  `);

  stmt.run(newClaimHash, existing.deviceId, userId);

  return {
    success: true,
    deviceId: existing.deviceId,
    newClaimCode
  };
}

/**
 * Validates the hardware device secret during WebSocket upgrade.
 */
export function verifyDeviceSecret(deviceId, secret, db = initDatabase()) {
  if (!deviceId || !secret) return false;

  const secretHash = sha256(secret);
  const stmt = db.prepare(`
    SELECT device_id FROM devices 
    WHERE device_id = ? AND secret_hash = ? AND revoked_at IS NULL
  `);

  const found = stmt.get(deviceId, secretHash);
  if (!found) return false;

  // Update last_seen timestamp
  const now = new Date().toISOString();
  db.prepare(`UPDATE devices SET last_seen = ? WHERE device_id = ?`).run(now, deviceId);

  return true;
}

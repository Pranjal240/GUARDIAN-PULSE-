#!/usr/bin/env node
/**
 * provision-device.mjs — Guardian Pulse
 * Admin script to provision a new ESP32 ECG device.
 * Generates:
 *  - Unique deviceId ("GP-" + 8 random chars)
 *  - 32-byte cryptographically secure device secret
 *  - One-time user claim code (XXXX-XXXX)
 * Hashes both secret and claim code before storing in the database.
 */

import { randomBytes, createHash } from 'node:crypto';
import { initDatabase, registerDevice, sha256, generateClaimCode } from '../backend/src/db.js';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const dbPath = process.env.DATABASE_PATH || path.resolve(__dirname, '../backend/devices.db');

function generateDeviceId() {
  const chars = '0123456789ABCDEFGHJKLMNPQRSTUVWXYZ';
  const bytes = randomBytes(8);
  let id = 'GP-';
  for (let i = 0; i < 8; i++) {
    id += chars[bytes[i] % chars.length];
  }
  return id;
}

function generateSecret() {
  return randomBytes(32).toString('hex');
}

function provision() {
  const db = initDatabase(dbPath);

  const deviceId = generateDeviceId();
  const deviceSecret = generateSecret();
  const claimCode = generateClaimCode();

  const secretHash = sha256(deviceSecret);
  const claimHash = sha256(claimCode);

  registerDevice(deviceId, secretHash, claimHash, db);

  console.log('\n======================================================');
  console.log('       🛡️ GUARDIAN PULSE — DEVICE PROVISIONED');
  console.log('======================================================');
  console.log(`Device ID:    ${deviceId}`);
  console.log(`Claim Code:   ${claimCode}   (Share with patient to pair)`);
  console.log(`Secret:       ${deviceSecret} (Flash to ESP32 NVS)`);
  console.log(`Database:     ${dbPath}`);
  console.log('------------------------------------------------------');
  console.log('ESP32 Firmware Configuration Snippet:');
  console.log(`const char* DEVICE_ID = "${deviceId}";`);
  console.log(`const char* DEVICE_SECRET = "${deviceSecret}";`);
  console.log('======================================================\n');
}

provision();

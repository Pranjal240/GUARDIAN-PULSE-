import { describe, it, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import {
  initDatabase,
  registerDevice,
  claimDevice,
  getDeviceByOwner,
  getDeviceById,
  unpairDevice,
  verifyDeviceSecret,
  sha256,
  generateClaimCode
} from '../src/db.js';

describe('Phase 2 — Device Registry & 1:1 Pairing Constraints', () => {
  let db;

  beforeEach(() => {
    // Fresh in-memory database for each test
    db = initDatabase(':memory:');
  });

  it('provisions and registers a new device with hashes only', () => {
    const deviceId = 'GP-TEST0001';
    const secret = 'super-secret-key-32-bytes-length';
    const claimCode = 'ABCD-1234';

    const secretHash = sha256(secret);
    const claimHash = sha256(claimCode);

    registerDevice(deviceId, secretHash, claimHash, db);

    const record = getDeviceById(deviceId, db);
    assert.equal(record.device_id, deviceId);
    assert.equal(record.secret_hash, secretHash);
    assert.equal(record.claim_hash, claimHash);
    assert.equal(record.owner_user_id, null);
  });

  it('verifies device hardware secret and updates last_seen', () => {
    const deviceId = 'GP-TEST0002';
    const secret = 'valid-device-secret-token';
    const secretHash = sha256(secret);
    const claimHash = sha256('CLAIM-123');

    registerDevice(deviceId, secretHash, claimHash, db);

    // Correct secret
    assert.equal(verifyDeviceSecret(deviceId, secret, db), true);
    const updated = getDeviceById(deviceId, db);
    assert.ok(updated.last_seen !== null, 'last_seen must be updated upon verification');

    // Wrong secret
    assert.equal(verifyDeviceSecret(deviceId, 'wrong-secret', db), false);

    // Non-existent device
    assert.equal(verifyDeviceSecret('GP-NONEXIST', secret, db), false);
  });

  it('allows an authenticated user to claim an unclaimed device', () => {
    const deviceId = 'GP-TEST0003';
    const claimCode = 'PAIR-8899';
    registerDevice(deviceId, sha256('secret'), sha256(claimCode), db);

    const userId = 'user_clerk_patient_1';
    const result = claimDevice(deviceId, claimCode, userId, db);

    assert.equal(result.success, true);
    assert.equal(result.deviceId, deviceId);

    const paired = getDeviceByOwner(userId, db);
    assert.equal(paired.deviceId, deviceId);

    // Claim hash must be wiped after successful claim
    const record = getDeviceById(deviceId, db);
    assert.equal(record.claim_hash, null);
    assert.equal(record.owner_user_id, userId);
  });

  it('rejects claim with wrong claim code or unknown device with generic message', () => {
    const deviceId = 'GP-TEST0004';
    registerDevice(deviceId, sha256('secret'), sha256('REAL-CODE'), db);

    assert.throws(
      () => claimDevice(deviceId, 'WRONG-CODE', 'user_clerk_patient_2', db),
      /Invalid device ID or claim code/
    );

    assert.throws(
      () => claimDevice('GP-NONEXIST', 'REAL-CODE', 'user_clerk_patient_2', db),
      /Invalid device ID or claim code/
    );
  });

  it('enforces 1:1 constraint — user cannot claim more than one device', () => {
    const dev1 = 'GP-TEST0005';
    const dev2 = 'GP-TEST0006';
    registerDevice(dev1, sha256('s1'), sha256('C1-1111'), db);
    registerDevice(dev2, sha256('s2'), sha256('C2-2222'), db);

    const userId = 'user_clerk_single_device';
    claimDevice(dev1, 'C1-1111', userId, db);

    // Attempting to claim a second device must be rejected
    assert.throws(
      () => claimDevice(dev2, 'C2-2222', userId, db),
      /User already has a paired device/
    );
  });

  it('enforces 1:1 constraint — second user cannot claim an already claimed device', () => {
    const dev = 'GP-TEST0007';
    registerDevice(dev, sha256('s'), sha256('CODE-777'), db);

    claimDevice(dev, 'CODE-777', 'user_first_owner', db);

    // Second user attempts to claim the same device
    assert.throws(
      () => claimDevice(dev, 'CODE-777', 'user_second_owner', db),
      /Invalid device ID or claim code/
    );
  });

  it('unpairs device, generates new claim code, and permits re-pairing', () => {
    const dev = 'GP-TEST0008';
    registerDevice(dev, sha256('s'), sha256('CODE-INITIAL'), db);

    const user = 'user_patient_to_unpair';
    claimDevice(dev, 'CODE-INITIAL', user, db);
    assert.ok(getDeviceByOwner(user, db) !== null);

    // Unpair
    const unpairRes = unpairDevice(user, db);
    assert.equal(unpairRes.success, true);
    assert.ok(unpairRes.newClaimCode !== undefined, 'Must issue a new claim code');

    // User now has no paired device
    assert.equal(getDeviceByOwner(user, db), null);

    // Device can be re-claimed using the new claim code
    const newOwner = 'user_new_owner';
    const reclaimRes = claimDevice(dev, unpairRes.newClaimCode, newOwner, db);
    assert.equal(reclaimRes.success, true);
    assert.equal(getDeviceByOwner(newOwner, db).deviceId, dev);
  });
});

import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { getCorsHeaders, isOriginAllowed, getAllowedOrigins } from '../src/cors.js';

describe('CORS Whitelist & Headers', () => {
  it('allows default localhost:3000 origin', () => {
    const origins = getAllowedOrigins();
    assert.equal(isOriginAllowed('http://localhost:3000', origins), true);
  });

  it('allows guardianpulse.in production domain', () => {
    const origins = getAllowedOrigins();
    assert.equal(isOriginAllowed('https://guardianpulse.in', origins), true);
    assert.equal(isOriginAllowed('https://www.guardianpulse.in', origins), true);
  });

  it('rejects unapproved third-party or attacker origins', () => {
    const origins = getAllowedOrigins();
    assert.equal(isOriginAllowed('https://evil-hacker.com', origins), false);
    assert.equal(isOriginAllowed('http://localhost:8080', origins), false);
    assert.equal(isOriginAllowed(null, origins), false);
    assert.equal(isOriginAllowed(undefined, origins), false);
  });

  it('parses custom origins from environment variable', () => {
    const origins = getAllowedOrigins('https://custom.app.railway.app, https://mobile.app');
    assert.equal(isOriginAllowed('https://custom.app.railway.app', origins), true);
    assert.equal(isOriginAllowed('https://mobile.app', origins), true);
    assert.equal(isOriginAllowed('http://localhost:3000', origins), true);
  });

  it('returns CORS headers for allowed origin with Vary: Origin', () => {
    const headers = getCorsHeaders('http://localhost:3000');
    assert.equal(headers['Access-Control-Allow-Origin'], 'http://localhost:3000');
    assert.equal(headers['Access-Control-Allow-Credentials'], 'true');
    assert.equal(headers['Vary'], 'Origin');
  });

  it('omits Access-Control-Allow-Origin for unauthorized origin', () => {
    const headers = getCorsHeaders('https://unauthorized-domain.com');
    assert.equal(headers['Access-Control-Allow-Origin'], undefined);
    assert.equal(headers['Vary'], 'Origin');
  });
});

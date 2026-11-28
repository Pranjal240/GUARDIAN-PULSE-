import { describe, it, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import {
  verifyClerkJWT,
  extractBearerToken,
  isValidDeviceId,
  clearJwksCache
} from '../src/auth.js';

function base64UrlEncode(data) {
  let str = '';
  if (typeof data === 'string') {
    str = Buffer.from(data, 'utf8').toString('base64');
  } else if (Buffer.isBuffer(data) || data instanceof Uint8Array) {
    str = Buffer.from(data).toString('base64');
  } else {
    str = Buffer.from(JSON.stringify(data), 'utf8').toString('base64');
  }
  return str.replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

async function createSignedToken(header, payload, privateKey) {
  const headerB64 = base64UrlEncode(header);
  const payloadB64 = base64UrlEncode(payload);
  const data = new TextEncoder().encode(`${headerB64}.${payloadB64}`);

  const signature = await crypto.subtle.sign(
    'RSASSA-PKCS1-v1_5',
    privateKey,
    data
  );

  const sigB64 = base64UrlEncode(new Uint8Array(signature));
  return `${headerB64}.${payloadB64}.${sigB64}`;
}

describe('Clerk JWT Verification & Device Auth', () => {
  let keyPair;
  let publicJwk;
  const kid = 'test-clerk-kid-1';

  beforeEach(async () => {
    clearJwksCache();
    // Generate RSA key pair in Web Crypto
    keyPair = await crypto.subtle.generateKey(
      {
        name: 'RSASSA-PKCS1-v1_5',
        modulusLength: 2048,
        publicExponent: new Uint8Array([1, 0, 1]),
        hash: 'SHA-256'
      },
      true,
      ['sign', 'verify']
    );

    publicJwk = await crypto.subtle.exportKey('jwk', keyPair.publicKey);
    publicJwk.kid = kid;
    publicJwk.use = 'sig';
    publicJwk.alg = 'RS256';
  });

  it('successfully verifies a valid Clerk JWT', async () => {
    const token = await createSignedToken(
      { alg: 'RS256', kid },
      {
        sub: 'user_2xyz123',
        iss: 'https://allowing-cub-75.clerk.accounts.dev',
        exp: Math.floor(Date.now() / 1000) + 3600,
        nbf: Math.floor(Date.now() / 1000) - 10
      },
      keyPair.privateKey
    );

    const result = await verifyClerkJWT(token, {
      jwksKeys: [publicJwk],
      expectedIssuer: 'https://allowing-cub-75.clerk.accounts.dev'
    });

    assert.equal(result.valid, true);
    assert.equal(result.userId, 'user_2xyz123');
  });

  it('rejects an expired token', async () => {
    const token = await createSignedToken(
      { alg: 'RS256', kid },
      {
        sub: 'user_expired',
        exp: Math.floor(Date.now() / 1000) - 60
      },
      keyPair.privateKey
    );

    await assert.rejects(
      async () => verifyClerkJWT(token, { jwksKeys: [publicJwk] }),
      /JWT has expired/
    );
  });

  it('rejects a token with future nbf', async () => {
    const token = await createSignedToken(
      { alg: 'RS256', kid },
      {
        sub: 'user_future',
        exp: Math.floor(Date.now() / 1000) + 3600,
        nbf: Math.floor(Date.now() / 1000) + 120
      },
      keyPair.privateKey
    );

    await assert.rejects(
      async () => verifyClerkJWT(token, { jwksKeys: [publicJwk] }),
      /JWT not active yet/
    );
  });

  it('rejects non-RS256 algorithms', async () => {
    const headerB64 = base64UrlEncode({ alg: 'HS256', kid });
    const payloadB64 = base64UrlEncode({ sub: 'user_hs256' });
    const fakeToken = `${headerB64}.${payloadB64}.fakesig`;

    await assert.rejects(
      async () => verifyClerkJWT(fakeToken, { jwksKeys: [publicJwk] }),
      /Unsupported JWT algorithm: HS256/
    );
  });

  it('rejects issuer mismatch', async () => {
    const token = await createSignedToken(
      { alg: 'RS256', kid },
      {
        sub: 'user_wrong_iss',
        iss: 'https://evil-issuer.com',
        exp: Math.floor(Date.now() / 1000) + 3600
      },
      keyPair.privateKey
    );

    await assert.rejects(
      async () =>
        verifyClerkJWT(token, {
          jwksKeys: [publicJwk],
          expectedIssuer: 'https://allowing-cub-75.clerk.accounts.dev'
        }),
      /JWT issuer mismatch/
    );
  });

  it('caches JWKS and reuses keys without re-fetching', async () => {
    let fetchCount = 0;
    const mockFetch = async () => {
      fetchCount++;
      return {
        ok: true,
        json: async () => ({ keys: [publicJwk] })
      };
    };

    const token = await createSignedToken(
      { alg: 'RS256', kid },
      {
        sub: 'user_cache_test',
        exp: Math.floor(Date.now() / 1000) + 3600
      },
      keyPair.privateKey
    );

    // Call twice
    await verifyClerkJWT(token, {
      jwksUrl: 'https://mock.clerk.dev/jwks',
      fetchFn: mockFetch
    });
    await verifyClerkJWT(token, {
      jwksUrl: 'https://mock.clerk.dev/jwks',
      fetchFn: mockFetch
    });

    assert.equal(fetchCount, 1, 'JWKS should be cached and fetched only once');
  });

  it('validates device ID format correctly', () => {
    assert.equal(isValidDeviceId('GP-ABC12345'), true);
    assert.equal(isValidDeviceId('GP-a9Z_k012'), true);
    assert.equal(isValidDeviceId('GP-short'), false);
    assert.equal(isValidDeviceId('GP-toolongdeviceid'), false);
    assert.equal(isValidDeviceId('INVALID-123'), false);
    assert.equal(isValidDeviceId(null), false);
  });

  it('extracts Bearer token correctly', () => {
    assert.equal(extractBearerToken('Bearer token_abc_123'), 'token_abc_123');
    assert.equal(extractBearerToken('Basic credentials'), null);
    assert.equal(extractBearerToken(''), null);
    assert.equal(extractBearerToken(null), null);
  });
});

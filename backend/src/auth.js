/**
 * auth.js — Guardian Pulse Backend
 * Strict Clerk JWT verification with JWKS in-memory caching.
 */

// In-memory JWKS cache
let jwksCache = {
  keys: null,
  expiresAt: 0,
  url: null
};

/**
 * Clears the JWKS cache (useful for tests).
 */
export function clearJwksCache() {
  jwksCache = { keys: null, expiresAt: 0, url: null };
}

/**
 * Safe base64url decode into UTF-8 string.
 */
export function base64UrlDecode(str) {
  let base64 = str.replace(/-/g, '+').replace(/_/g, '/');
  while (base64.length % 4 !== 0) {
    base64 += '=';
  }
  return Buffer.from(base64, 'base64').toString('utf8');
}

/**
 * Safe base64url decode into Uint8Array.
 */
export function base64UrlToUint8Array(str) {
  let base64 = str.replace(/-/g, '+').replace(/_/g, '/');
  while (base64.length % 4 !== 0) {
    base64 += '=';
  }
  return new Uint8Array(Buffer.from(base64, 'base64'));
}

/**
 * Fetches JWKS with in-memory caching.
 */
export async function getJwksKeys(jwksUrl, fetchFn = fetch, ttlMs = 3600000) {
  const now = Date.now();
  if (jwksCache.keys && jwksCache.url === jwksUrl && now < jwksCache.expiresAt) {
    return jwksCache.keys;
  }

  const res = await fetchFn(jwksUrl);
  if (!res.ok) {
    throw new Error(`Failed to fetch JWKS: HTTP ${res.status}`);
  }

  const data = await res.json();
  if (!data || !Array.isArray(data.keys)) {
    throw new Error('Invalid JWKS response structure');
  }

  jwksCache = {
    keys: data.keys,
    expiresAt: now + ttlMs,
    url: jwksUrl
  };

  return data.keys;
}

/**
 * Verifies a Clerk JWT.
 * 
 * Enforces:
 * - Alg strictly 'RS256'
 * - kid lookup in JWKS
 * - Web Crypto RSASSA-PKCS1-v1_5 signature check
 * - Expiration (exp)
 * - Not-before (nbf) with 5s clock skew
 * - Issuer (iss) validation against expected issuer
 * - Authorized party (azp) or audience (aud) validation if configured
 */
export async function verifyClerkJWT(token, options = {}) {
  if (!token) throw new Error('No authorization token provided');

  const {
    jwksUrl = process.env.CLERK_JWKS_URL || 'https://allowing-cub-75.clerk.accounts.dev/.well-known/jwks.json',
    expectedIssuer = process.env.CLERK_ISSUER,
    expectedAzp = process.env.CLERK_AUTHORIZED_PARTY,
    fetchFn = fetch,
    clockSkewMs = 5000,
    jwksKeys = null
  } = options;

  const parts = token.split('.');
  if (parts.length !== 3) {
    throw new Error('Malformed JWT structure: must have 3 parts');
  }

  const [headerB64, payloadB64, signatureB64] = parts;

  // 1. Decode & validate header
  let header;
  try {
    header = JSON.parse(base64UrlDecode(headerB64));
  } catch {
    throw new Error('Invalid JWT header JSON');
  }

  if (header.alg !== 'RS256') {
    throw new Error(`Unsupported JWT algorithm: ${header.alg}. Expected RS256`);
  }

  if (!header.kid) {
    throw new Error('JWT header missing key id (kid)');
  }

  // 2. Obtain JWKS public keys
  const keys = jwksKeys || await getJwksKeys(jwksUrl, fetchFn);
  const key = keys.find(k => k.kid === header.kid);
  if (!key) {
    throw new Error(`JWT key with kid '${header.kid}' not found in JWKS`);
  }

  // 3. Import public key via Web Crypto
  const publicKey = await crypto.subtle.importKey(
    'jwk',
    key,
    { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' },
    false,
    ['verify']
  );

  // 4. Verify signature
  const data = new TextEncoder().encode(`${headerB64}.${payloadB64}`);
  const signature = base64UrlToUint8Array(signatureB64);

  const isValid = await crypto.subtle.verify(
    'RSASSA-PKCS1-v1_5',
    publicKey,
    signature,
    data
  );

  if (!isValid) {
    throw new Error('Invalid JWT signature');
  }

  // 5. Decode and validate payload
  let payload;
  try {
    payload = JSON.parse(base64UrlDecode(payloadB64));
  } catch {
    throw new Error('Invalid JWT payload JSON');
  }

  const now = Date.now();

  // Expiration check
  if (payload.exp && payload.exp * 1000 < now - clockSkewMs) {
    throw new Error('JWT has expired');
  }

  // Not-before check
  if (payload.nbf && payload.nbf * 1000 > now + clockSkewMs) {
    throw new Error('JWT not active yet (nbf)');
  }

  // Issuer check
  if (expectedIssuer && payload.iss !== expectedIssuer) {
    throw new Error(`JWT issuer mismatch: expected '${expectedIssuer}', got '${payload.iss}'`);
  }

  // Authorized party (azp) or audience (aud) check
  if (expectedAzp) {
    const tokenAzp = payload.azp;
    const tokenAud = Array.isArray(payload.aud) ? payload.aud : [payload.aud];
    if (tokenAzp !== expectedAzp && !tokenAud.includes(expectedAzp)) {
      throw new Error(`JWT audience/azp mismatch: expected '${expectedAzp}'`);
    }
  }

  if (!payload.sub) {
    throw new Error('JWT payload missing subject (sub)');
  }

  return {
    userId: payload.sub,
    payload,
    valid: true
  };
}

/**
 * Extracts Bearer token from HTTP Authorization header.
 */
export function extractBearerToken(authHeader) {
  if (!authHeader) return null;
  const [scheme, token] = authHeader.trim().split(/\s+/);
  if (scheme !== 'Bearer' || !token) return null;
  return token;
}

/**
 * Validates ESP32 Device ID format ("GP-" followed by 8 alphanumeric characters).
 */
export function isValidDeviceId(deviceId) {
  if (typeof deviceId !== 'string') return false;
  return /^GP-[A-Za-z0-9_-]{8}$/.test(deviceId);
}

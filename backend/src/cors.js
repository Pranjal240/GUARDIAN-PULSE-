/**
 * cors.js — Guardian Pulse Backend
 * Strict CORS whitelist validation and header generation.
 */

const DEFAULT_ALLOWED_ORIGINS = [
  'http://localhost:3000',
  'http://localhost:3001',
  'https://guardianpulse.in',
  'https://www.guardianpulse.in'
];

/**
 * Resolves the list of allowed origins from defaults + environment.
 */
export function getAllowedOrigins(customOriginsStr) {
  const custom = customOriginsStr
    ? customOriginsStr.split(',').map(s => s.trim().replace(/\/$/, '')).filter(Boolean)
    : [];
  return Array.from(new Set([...DEFAULT_ALLOWED_ORIGINS, ...custom]));
}

/**
 * Checks if an origin is permitted.
 */
export function isOriginAllowed(origin, allowedList) {
  if (!origin) return false;
  const cleanOrigin = origin.trim().replace(/\/$/, '');
  return allowedList.includes(cleanOrigin);
}

/**
 * Generates CORS headers for a request.
 */
export function getCorsHeaders(reqOrigin, customOriginsStr) {
  const allowed = getAllowedOrigins(customOriginsStr);
  const headers = {
    'Vary': 'Origin',
    'Access-Control-Allow-Methods': 'GET, POST, PUT, DELETE, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, Authorization, X-Device-Id, X-Requested-With',
    'Access-Control-Max-Age': '86400'
  };

  if (isOriginAllowed(reqOrigin, allowed)) {
    headers['Access-Control-Allow-Origin'] = reqOrigin;
    headers['Access-Control-Allow-Credentials'] = 'true';
  }

  return headers;
}

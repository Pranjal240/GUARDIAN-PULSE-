/**
 * ticket.js — Guardian Pulse Backend
 * Ephemeral, single-use viewer authorization tickets (valid 30s).
 */

import { randomBytes } from 'node:crypto';

// In-memory single-use ticket store: ticketString -> { userId, deviceId, expiresAt }
const tickets = new Map();

/**
 * Issues a single-use viewer ticket bound to a specific user and their paired device.
 */
export function issueTicket(userId, deviceId, ttlMs = 30000) {
  if (!userId || !deviceId) {
    throw new Error('Ticket requires both userId and deviceId');
  }

  const ticket = randomBytes(24).toString('hex');
  const now = Date.now();
  const expiresAt = now + ttlMs;

  tickets.set(ticket, {
    userId,
    deviceId,
    expiresAt
  });

  // Self-cleaning timeout
  setTimeout(() => {
    if (tickets.has(ticket)) {
      tickets.delete(ticket);
    }
  }, ttlMs + 5000).unref();

  return {
    ticket,
    deviceId,
    expiresAt
  };
}

/**
 * Consumes a single-use ticket.
 * If valid and not expired, removes the ticket immediately and returns ticket data.
 */
export function consumeTicket(ticket) {
  if (!ticket || typeof ticket !== 'string') return null;

  const data = tickets.get(ticket);
  if (!data) return null;

  // Single-use guarantee: remove immediately
  tickets.delete(ticket);

  if (Date.now() > data.expiresAt) {
    return null; // Expired
  }

  return {
    userId: data.userId,
    deviceId: data.deviceId
  };
}

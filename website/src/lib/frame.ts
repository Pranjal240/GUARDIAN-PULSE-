/**
 * Seconds since the previous animation frame. A frame can be stamped slightly before the moment the
 * loop was started, and a negative step makes exponential easing run away from its target.
 */
export const frameSeconds = (now: number, last: number) => Math.min(0.05, Math.max(0, (now - last) / 1000))

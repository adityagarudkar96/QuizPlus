/**
 * In-memory sliding window rate limiter for Socket.IO events.
 * Designed for the single-backend-instance MVP with periodic cleanup.
 */
export class SlidingWindowRateLimiter {
  constructor({ max, windowMs, cleanupIntervalMs = 60_000 }) {
    this.max = max;
    this.windowMs = windowMs;
    this.buckets = new Map();

    this.cleanupTimer = setInterval(() => {
      this.cleanup();
    }, cleanupIntervalMs);

    // Never keep the Node.js event loop alive purely for cleanup
    if (typeof this.cleanupTimer.unref === "function") {
      this.cleanupTimer.unref();
    }
  }

  /**
   * Attempts to consume one slot for `key`.
   * Returns `{ allowed: true, remaining }` or `{ allowed: false, retryAfterMs }`.
   */
  consume(key, now = Date.now()) {
    const cutoff = now - this.windowMs;
    const existing = this.buckets.get(key);
    const timestamps = existing ? existing.filter((ts) => ts > cutoff) : [];

    if (timestamps.length >= this.max) {
      const oldest = timestamps[0];
      const retryAfterMs = Math.max(0, oldest + this.windowMs - now);
      this.buckets.set(key, timestamps);
      return { allowed: false, remaining: 0, retryAfterMs };
    }

    timestamps.push(now);
    this.buckets.set(key, timestamps);
    return { allowed: true, remaining: this.max - timestamps.length, retryAfterMs: 0 };
  }

  cleanup(now = Date.now()) {
    const cutoff = now - this.windowMs;
    for (const [key, timestamps] of this.buckets.entries()) {
      const fresh = timestamps.filter((ts) => ts > cutoff);
      if (fresh.length === 0) {
        this.buckets.delete(key);
      } else if (fresh.length !== timestamps.length) {
        this.buckets.set(key, fresh);
      }
    }
  }

  clearKey(key) {
    this.buckets.delete(key);
  }

  dispose() {
    clearInterval(this.cleanupTimer);
    this.buckets.clear();
  }
}

/**
 * Extracts a server-derived client IP address from a Socket.IO handshake.
 * Trusts the first X-Forwarded-For hop only in production (behind a single proxy).
 */
export function getSocketClientIp(socket, isProduction) {
  if (isProduction) {
    const forwarded = socket.handshake?.headers?.["x-forwarded-for"];
    if (typeof forwarded === "string" && forwarded.trim()) {
      const firstIp = forwarded.split(",")[0].trim();
      if (firstIp) {
        return firstIp;
      }
    }
  }

  return socket.handshake?.address || socket.conn?.remoteAddress || "unknown";
}

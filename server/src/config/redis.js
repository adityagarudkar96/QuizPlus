import Redis from "ioredis";
import { env } from "./env.js";
import { AppError } from "../utils/AppError.js";

let redisClient = null;
let redisReady = false;
let lastErrorLogAt = 0;
let onRedisReadyCallback = null;

const ERROR_LOG_THROTTLE_MS = 15000;

export function setOnRedisReady(callback) {
  onRedisReadyCallback = typeof callback === "function" ? callback : null;
}

function logRedisError(message) {
  const now = Date.now();
  if (now - lastErrorLogAt >= ERROR_LOG_THROTTLE_MS) {
    lastErrorLogAt = now;
    console.error(`[Redis] ${message}`);
  }
}

/**
 * Initiates a non-blocking Redis connection.
 * Failure never prevents the HTTP server from starting.
 */
export function connectRedis() {
  if (!env.redisUrl) {
    redisReady = false;
    console.warn("[Redis] REDIS_URL not configured — running without Redis");
    return null;
  }

  if (redisClient) {
    return redisClient;
  }

  const client = new Redis(env.redisUrl, {
    lazyConnect: true,
    enableOfflineQueue: false,
    maxRetriesPerRequest: 1,
    connectTimeout: 5000,
    retryStrategy(times) {
      return Math.min(times * 1000, 10000);
    },
  });

  client.on("ready", () => {
    redisReady = true;
    console.log("[Redis] connected and ready");
    if (onRedisReadyCallback) {
      Promise.resolve(onRedisReadyCallback()).catch((err) => {
        console.error("[Redis] ready hook failed:", err?.message || err);
      });
    }
  });

  client.on("reconnecting", () => {
    redisReady = false;
  });

  client.on("close", () => {
    redisReady = false;
  });

  client.on("end", () => {
    redisReady = false;
  });

  client.on("error", (err) => {
    redisReady = false;
    // Log only the error message/code, never the connection URL
    const detail = err?.code || err?.message || "connection error";
    logRedisError(`connection unavailable (${detail})`);
  });

  redisClient = client;

  client.connect().catch((err) => {
    redisReady = false;
    const detail = err?.code || err?.message || "initial connection failed";
    logRedisError(`initial connection failed (${detail}); will keep retrying`);
  });

  return redisClient;
}

export function isRedisReady() {
  return Boolean(redisClient && redisReady && redisClient.status === "ready");
}

export function getRedisStatus() {
  if (!env.redisUrl) {
    return "disconnected";
  }
  if (isRedisReady()) {
    return "connected";
  }
  if (redisClient && (redisClient.status === "connecting" || redisClient.status === "reconnecting")) {
    return "connecting";
  }
  return "disconnected";
}

/**
 * Returns the ready Redis client or throws a controlled 503 error
 * for Redis-dependent operations.
 */
export function requireRedisClient() {
  if (!isRedisReady()) {
    throw new AppError(
      "Real-time game state service is temporarily unavailable",
      503,
      "REDIS_UNAVAILABLE"
    );
  }
  return redisClient;
}

export async function disconnectRedis() {
  if (!redisClient) {
    return;
  }
  const client = redisClient;
  redisClient = null;
  redisReady = false;
  try {
    await client.quit();
  } catch {
    client.disconnect();
  }
  console.log("[Redis] disconnected");
}

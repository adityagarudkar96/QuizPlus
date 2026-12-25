import dotenv from "dotenv";

dotenv.config();

const UNIT_TO_MS = {
  ms: 1,
  s: 1000,
  m: 60 * 1000,
  h: 60 * 60 * 1000,
  d: 24 * 60 * 60 * 1000,
  w: 7 * 24 * 60 * 60 * 1000,
};

/**
 * Parses a jsonwebtoken-compatible expiresIn value (e.g. "7d", "24h", "3600")
 * into milliseconds for HTTP-only cookie maxAge.
 */
export function parseDurationToMs(value) {
  if (typeof value === "number" && Number.isFinite(value) && value > 0) {
    return Math.round(value * 1000);
  }

  if (typeof value !== "string") {
    throw new Error("JWT_EXPIRES_IN must be a positive duration string or number of seconds");
  }

  const trimmed = value.trim();
  if (/^\d+$/.test(trimmed)) {
    const seconds = Number(trimmed);
    if (seconds > 0) {
      return seconds * 1000;
    }
  }

  const match = trimmed.match(/^(\d+(?:\.\d+)?)\s*(ms|s|m|h|d|w)$/i);
  if (!match) {
    throw new Error(`Invalid JWT_EXPIRES_IN format: "${trimmed}". Use e.g. "7d", "24h", "30m", or seconds.`);
  }

  const amount = Number(match[1]);
  const unit = match[2].toLowerCase();
  if (!Number.isFinite(amount) || amount <= 0) {
    throw new Error("JWT_EXPIRES_IN must be greater than zero");
  }

  return Math.round(amount * UNIT_TO_MS[unit]);
}

function getRequiredEnv(name) {
  const value = process.env[name];
  if (!value || !value.trim()) {
    throw new Error(`Missing required environment variable: ${name}`);
  }
  return value.trim();
}

function getPositiveIntEnv(name, fallback) {
  const raw = process.env[name];
  if (!raw || !raw.trim()) {
    return fallback;
  }
  const parsed = Number.parseInt(raw.trim(), 10);
  if (!Number.isFinite(parsed) || parsed <= 0) {
    throw new Error(`Environment variable ${name} must be a positive integer`);
  }
  return parsed;
}

const nodeEnv = (process.env.NODE_ENV || "development").trim();
const rawJwtExpiresIn = (process.env.JWT_EXPIRES_IN || "7d").trim();
// Normalize numeric strings to numbers so jsonwebtoken and cookie maxAge both treat them as seconds
const jwtExpiresIn = /^\d+$/.test(rawJwtExpiresIn) ? Number(rawJwtExpiresIn) : rawJwtExpiresIn;

export const env = Object.freeze({
  nodeEnv,
  isProduction: nodeEnv === "production",
  port: getPositiveIntEnv("PORT", 5000),
  mongoUri: getRequiredEnv("MONGO_URI"),
  jwtSecret: getRequiredEnv("JWT_SECRET"),
  jwtExpiresIn,
  jwtMaxAgeMs: parseDurationToMs(rawJwtExpiresIn),
  redisUrl: (process.env.REDIS_URL || "").trim(),
  clientUrl: getRequiredEnv("CLIENT_URL").replace(/\/+$/, ""),
  roomTtlSeconds: getPositiveIntEnv("ROOM_TTL_SECONDS", 3600),
  playerSessionTtlSeconds: getPositiveIntEnv("PLAYER_SESSION_TTL_SECONDS", 86400),
});

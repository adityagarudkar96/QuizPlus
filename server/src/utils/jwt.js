import jwt from "jsonwebtoken";
import { env } from "../config/env.js";

export const AUTH_COOKIE_NAME = "quizpulse_token";

export function signAuthToken(userId) {
  return jwt.sign({ sub: String(userId) }, env.jwtSecret, {
    expiresIn: env.jwtExpiresIn,
  });
}

export function verifyAuthToken(token) {
  return jwt.verify(token, env.jwtSecret);
}

export function getAuthClearCookieOptions() {
  return {
    httpOnly: true,
    path: "/",
    secure: env.isProduction,
    sameSite: env.isProduction ? "none" : "lax",
  };
}

export function getAuthCookieOptions() {
  return {
    ...getAuthClearCookieOptions(),
    maxAge: env.jwtMaxAgeMs,
  };
}

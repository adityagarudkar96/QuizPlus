import mongoose from "mongoose";
import { User } from "../../models/User.js";
import { parseCookieHeader } from "../../utils/cookies.js";
import { AUTH_COOKIE_NAME, verifyAuthToken } from "../../utils/jwt.js";

/**
 * Socket.IO handshake middleware.
 * - If a valid `quizpulse_token` HTTP-only cookie is present, attaches `socket.data.host`.
 * - Missing or invalid cookies never block anonymous player connections; host-only events
 *   independently enforce `socket.data.host`.
 */
export async function socketAuthMiddleware(socket, next) {
  socket.data.host = null;
  socket.data.player = null;

  try {
    const cookies = parseCookieHeader(socket.handshake?.headers?.cookie);
    const token = cookies[AUTH_COOKIE_NAME];
    if (!token) {
      return next();
    }

    const payload = verifyAuthToken(token);
    const userId = payload?.sub;
    if (!userId || !mongoose.isValidObjectId(userId)) {
      return next();
    }

    const user = await User.findById(userId).select("_id name email").lean();
    if (!user) {
      return next();
    }

    socket.data.host = {
      id: user._id.toString(),
      name: user.name,
      email: user.email,
    };
  } catch {
    // Invalid/expired cookie: continue as anonymous socket
    socket.data.host = null;
  }

  return next();
}

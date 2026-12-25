import { Server } from "socket.io";
import { env } from "./env.js";
import {
  disposeAllGameTimers,
  recoverActiveRoomTimers,
} from "../services/game.service.js";
import {
  recoverUnpersistedResults,
  startPersistenceRecoveryLoop,
  stopPersistenceRecoveryLoop,
} from "../services/result.service.js";
import { registerGameHandlers } from "../sockets/handlers/game.handler.js";
import {
  createRoomRateLimiters,
  registerRoomHandlers,
} from "../sockets/handlers/room.handler.js";
import { socketAuthMiddleware } from "../sockets/middleware/socketAuth.middleware.js";
import { isRedisReady, setOnRedisReady } from "./redis.js";

let ioInstance = null;
let rateLimiters = null;

/**
 * Attaches Socket.IO to the shared Express HTTP server.
 * Registers host auth middleware, room/lobby handlers, and Phase 4 gameplay handlers.
 */
export function initSocket(httpServer) {
  rateLimiters = createRoomRateLimiters();

  ioInstance = new Server(httpServer, {
    cors: {
      origin: env.clientUrl,
      methods: ["GET", "POST"],
      credentials: true,
    },
  });

  ioInstance.use(socketAuthMiddleware);

  ioInstance.on("connection", (socket) => {
    registerRoomHandlers(ioInstance, socket, rateLimiters);
    registerGameHandlers(ioInstance, socket, rateLimiters);
  });

  // Recover active question timers and unpersisted completed results on startup / Redis reconnect
  const runRecovery = async () => {
    await recoverActiveRoomTimers(ioInstance);
    await recoverUnpersistedResults(ioInstance);
  };

  setOnRedisReady(runRecovery);
  startPersistenceRecoveryLoop(ioInstance);
  if (isRedisReady()) {
    runRecovery().catch((err) => {
      console.error("[Startup] Failed to recover active game/result state:", err?.message || err);
    });
  }

  return ioInstance;
}

export function getIO() {
  return ioInstance;
}

export function disposeSocketResources() {
  setOnRedisReady(null);
  stopPersistenceRecoveryLoop();
  disposeAllGameTimers();
  if (rateLimiters) {
    rateLimiters.dispose();
    rateLimiters = null;
  }
}

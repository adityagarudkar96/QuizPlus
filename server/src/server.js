import http from "http";
import app from "./app.js";
import { connectDB, disconnectDB } from "./config/db.js";
import { env } from "./config/env.js";
import { connectRedis, disconnectRedis } from "./config/redis.js";
import { disposeSocketResources, initSocket } from "./config/socket.js";
import { GameResult } from "./models/GameResult.js";
import { Quiz } from "./models/Quiz.js";
import { User } from "./models/User.js";

let httpServer = null;
let io = null;
let isShuttingDown = false;

async function startServer() {
  try {
    // MongoDB is a required dependency: fail fast before listening
    await connectDB();
    await Promise.all([User.init(), Quiz.init(), GameResult.init()]);
  } catch (err) {
    console.error("[Startup] MongoDB connection failed:", err?.message || "Unknown error");
    process.exit(1);
  }

  // Redis is non-blocking: server starts even if Redis is unavailable
  connectRedis();

  httpServer = http.createServer(app);
  io = initSocket(httpServer);

  httpServer.listen(env.port, () => {
    console.log(`QuizPulse server listening on port ${env.port} (${env.nodeEnv})`);
  });
}

async function shutdown(signal) {
  if (isShuttingDown) {
    return;
  }
  isShuttingDown = true;
  console.log(`[Shutdown] Received ${signal}, closing services...`);

  // Unref'd safety timeout ensures the process exits even if connections hang
  const forceExitTimer = setTimeout(() => {
    console.error(
      `[Shutdown] Timed out after ${env.shutdownTimeoutMs}ms, forcing exit`
    );
    process.exit(1);
  }, env.shutdownTimeoutMs);
  forceExitTimer.unref();

  try {
    if (io) {
      await new Promise((resolve) => io.close(resolve));
    } else if (httpServer) {
      await new Promise((resolve) => httpServer.close(resolve));
    }
    disposeSocketResources();
    await disconnectRedis();
    await disconnectDB();
    clearTimeout(forceExitTimer);
    process.exit(0);
  } catch (err) {
    console.error("[Shutdown] Error during shutdown:", err?.message || "Unknown error");
    clearTimeout(forceExitTimer);
    process.exit(1);
  }
}

process.on("SIGINT", () => shutdown("SIGINT"));
process.on("SIGTERM", () => shutdown("SIGTERM"));

startServer();

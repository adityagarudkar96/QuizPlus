import { env } from "../../config/env.js";
import {
  ensureDeadlineEnforced,
  getEligibleProgress,
  getGameStateSnapshot,
  tryCloseQuestion,
} from "../../services/game.service.js";
import {
  cleanupClosedRoom,
  createRoom,
  hashSessionToken,
  joinRoom,
  leaveRoom,
  markPlayerDisconnected,
  markRoomClosed,
  reconnectPlayer,
  rejoinHostRoom,
  verifyPlayerSession,
} from "../../services/room.service.js";
import { AppError } from "../../utils/AppError.js";
import { ROOM_STATUS, getSocketRoomName } from "../../utils/constants.js";
import {
  SlidingWindowRateLimiter,
  getSocketClientIp,
} from "../../utils/socketRateLimit.js";
import {
  validateCreateRoomPayload,
  validateJoinRoomPayload,
  validateReconnectPayload,
  validateRoomCodePayload,
} from "../../validators/room.validator.js";

function toErrorPayload(err) {
  if (err instanceof AppError) {
    return {
      code: err.code || "INTERNAL_ERROR",
      message: err.message,
    };
  }

  console.error("[Socket.IO] Unexpected error:", err?.message || "Unknown error");
  return {
    code: "INTERNAL_ERROR",
    message: "An unexpected server error occurred",
  };
}

function respond(socket, ack, payload) {
  if (typeof ack === "function") {
    ack(payload);
    return;
  }
  if (!payload.success && payload.error) {
    socket.emit("error", payload.error);
  }
}

function respondSuccess(socket, ack, data, message) {
  const payload = { success: true };
  if (message) {
    payload.message = message;
  }
  if (data !== undefined) {
    payload.data = data;
  }
  respond(socket, ack, payload);
}

function respondError(socket, ack, err) {
  respond(socket, ack, {
    success: false,
    error: toErrorPayload(err),
  });
}

function requireHost(socket) {
  const host = socket.data?.host;
  if (!host || !host.id) {
    throw new AppError("Host authentication required", 401, "UNAUTHORIZED");
  }
  return host;
}

function checkRateLimit(limiter, key, message) {
  const result = limiter.consume(key);
  if (!result.allowed) {
    throw new AppError(message, 429, "RATE_LIMITED");
  }
}

export function createRoomRateLimiters(limits = env.socketRateLimits) {
  return {
    roomCreate: new SlidingWindowRateLimiter(limits.roomCreate),
    roomJoinPerSocket: new SlidingWindowRateLimiter(limits.roomJoinPerSocket),
    roomJoinPerIp: new SlidingWindowRateLimiter(limits.roomJoinPerIp),
    reconnectPerSocket: new SlidingWindowRateLimiter(limits.reconnectPerSocket),
    roomRejoinPerSocket: new SlidingWindowRateLimiter(limits.roomRejoinPerSocket),
    gameSubmitAnswer: new SlidingWindowRateLimiter(limits.gameSubmitAnswer),
    dispose() {
      this.roomCreate.dispose();
      this.roomJoinPerSocket.dispose();
      this.roomJoinPerIp.dispose();
      this.reconnectPerSocket.dispose();
      this.roomRejoinPerSocket.dispose();
      this.gameSubmitAnswer.dispose();
    },
    clearSocket(socketId) {
      this.roomJoinPerSocket.clearKey(socketId);
      this.reconnectPerSocket.clearKey(socketId);
      this.roomRejoinPerSocket.clearKey(socketId);
      this.gameSubmitAnswer.clearKey(socketId);
    },
  };
}

export function registerRoomHandlers(io, socket, limiters) {
  // HOST: Create a new WAITING room from an owned quiz with >= 1 question
  socket.on("room:create", async (payload, ack) => {
    try {
      const host = requireHost(socket);
      checkRateLimit(
        limiters.roomCreate,
        host.id,
        "Too many room creation attempts. Please wait a few minutes."
      );

      const { quizId } = validateCreateRoomPayload(payload);
      const room = await createRoom(host.id, quizId);

      await socket.join(getSocketRoomName(room.roomCode));
      socket.emit("room:created", room);
      respondSuccess(socket, ack, room, "Room created successfully");
    } catch (err) {
      respondError(socket, ack, err);
    }
  });

  // HOST: Restore lobby state after page refresh/reconnect
  socket.on("room:rejoin", async (payload, ack) => {
    try {
      const host = requireHost(socket);
      checkRateLimit(
        limiters.roomRejoinPerSocket,
        socket.id,
        "Too many rejoin attempts. Please slow down."
      );

      const { roomCode } = validateRoomCodePayload(payload);
      const room = await rejoinHostRoom(host.id, roomCode);
      const didClose = await ensureDeadlineEnforced(io, roomCode).catch(() => false);
      const game = await getGameStateSnapshot(roomCode);

      if (didClose && game?.status) {
        room.status = game.status;
      }

      await socket.join(getSocketRoomName(room.roomCode));
      const responsePayload = game ? { ...room, game } : room;
      respondSuccess(socket, ack, responsePayload, "Rejoined room lobby");
    } catch (err) {
      respondError(socket, ack, err);
    }
  });

  // HOST: Close a WAITING room immediately and free the quiz
  socket.on("room:close", async (payload, ack) => {
    try {
      const host = requireHost(socket);
      const { roomCode } = validateRoomCodePayload(payload);

      // Step 1: Atomically verify ownership + WAITING status and flip to CLOSED
      const closedSnapshot = await markRoomClosed(host.id, roomCode);
      const socketRoom = getSocketRoomName(roomCode);

      // Step 2: Emit room:closed to all connected sockets in the room
      io.to(socketRoom).emit("room:closed", {
        roomCode,
        message: "The host closed this room.",
      });

      // Step 3: Clean up Redis keys and active-room index
      try {
        await cleanupClosedRoom(closedSnapshot);
      } catch (cleanupErr) {
        console.error(
          `[RoomHandler] Failed to clean up closed room ${roomCode}:`,
          cleanupErr?.message || cleanupErr
        );
      }

      // Step 4: Detach sockets from the closed Socket.IO room
      io.in(socketRoom).socketsLeave(socketRoom);

      respondSuccess(socket, ack, { roomCode, status: "CLOSED" }, "Room closed successfully");
    } catch (err) {
      respondError(socket, ack, err);
    }
  });

  // PLAYER: Join a WAITING room as a new player
  socket.on("room:join", async (payload, ack) => {
    try {
      checkRateLimit(
        limiters.roomJoinPerSocket,
        socket.id,
        "Too many join attempts. Please wait a moment."
      );

      const clientIp = getSocketClientIp(socket, env.isProduction);
      checkRateLimit(
        limiters.roomJoinPerIp,
        clientIp,
        "Too many players joining from this network. Please wait a moment."
      );

      const { roomCode, nickname } = validateJoinRoomPayload(payload);
      const joined = await joinRoom({
        roomCode,
        nickname,
        socketId: socket.id,
      });

      const socketRoom = getSocketRoomName(roomCode);
      await socket.join(socketRoom);

      socket.data.player = {
        playerId: joined.playerId,
        roomCode,
        sessionHash: hashSessionToken(joined.sessionToken),
      };

      // Broadcast public player info only (never sessionToken)
      socket.to(socketRoom).emit("room:player-joined", {
        player: joined.player,
        playerCount: joined.lobby.playerCount,
      });
      io.to(socketRoom).emit("room:updated", joined.lobby);

      respondSuccess(
        socket,
        ack,
        {
          playerId: joined.playerId,
          sessionToken: joined.sessionToken,
          roomCode: joined.roomCode,
          nickname: joined.nickname,
          status: joined.status,
          lobby: joined.lobby,
        },
        "Joined room successfully"
      );
    } catch (err) {
      respondError(socket, ack, err);
    }
  });

  // PLAYER: Reconnect with existing player session token
  socket.on("game:reconnect", async (payload, ack) => {
    try {
      checkRateLimit(
        limiters.reconnectPerSocket,
        socket.id,
        "Too many reconnection attempts. Please wait a moment."
      );

      const { roomCode, playerId, sessionToken } = validateReconnectPayload(payload);
      const result = await reconnectPlayer({
        roomCode,
        playerId,
        sessionToken,
        socketId: socket.id,
      });

      // Disconnect stale socket if one is still open for this player
      if (result.previousSocketId) {
        const oldSocket = io.sockets.sockets.get(result.previousSocketId);
        if (oldSocket) {
          oldSocket.data.player = null;
          oldSocket.leave(getSocketRoomName(roomCode));
          oldSocket.disconnect(true);
        }
      }

      const socketRoom = getSocketRoomName(roomCode);
      await socket.join(socketRoom);

      socket.data.player = {
        playerId: result.playerId,
        roomCode: result.roomCode,
        sessionHash: result.expectedHash,
      };

      const didClose = await ensureDeadlineEnforced(io, result.roomCode).catch(() => false);
      const game = await getGameStateSnapshot(result.roomCode, { playerId: result.playerId });
      const effectiveStatus = didClose && game?.status ? game.status : result.status;
      const lobby = didClose && game?.status ? { ...result.lobby, status: effectiveStatus } : result.lobby;

      const reconnectPayload = {
        playerId: result.playerId,
        roomCode: result.roomCode,
        nickname: result.nickname,
        status: effectiveStatus,
        lobby,
        ...(game ? { game } : {}),
      };

      socket.emit("player:reconnected", reconnectPayload);
      io.to(socketRoom).emit("room:updated", lobby);
      respondSuccess(socket, ack, reconnectPayload, "Reconnected successfully");
    } catch (err) {
      respondError(socket, ack, err);
    }
  });

  // PLAYER: Voluntary leave (permanently removes player, frees nickname/slot, invalidates token)
  socket.on("room:leave", async (payload, ack) => {
    try {
      let targetRoomCode;
      let targetPlayerId;
      let targetSessionHash;

      if (socket.data?.player) {
        targetRoomCode = socket.data.player.roomCode;
        targetPlayerId = socket.data.player.playerId;
        targetSessionHash = socket.data.player.sessionHash;
      } else {
        const creds = validateReconnectPayload(payload);
        const verified = await verifyPlayerSession(creds);
        targetRoomCode = creds.roomCode;
        targetPlayerId = creds.playerId;
        targetSessionHash = verified.expectedHash;
      }

      const result = await leaveRoom({
        roomCode: targetRoomCode,
        playerId: targetPlayerId,
        sessionHash: targetSessionHash,
      });

      // Clear socket identity before leaving so disconnect handler is a guaranteed no-op
      socket.data.player = null;
      const socketRoom = getSocketRoomName(targetRoomCode);
      socket.leave(socketRoom);

      if (result.action !== "COMPLETED_NOOP") {
        io.to(socketRoom).emit("room:player-left", {
          player: result.player,
          playerCount: result.lobby.playerCount,
          totalPlayers: result.lobby.totalPlayers,
          eligiblePlayers: result.lobby.eligiblePlayers,
        });
        io.to(socketRoom).emit("room:updated", result.lobby);
      }

      // If leaving during QUESTION_ACTIVE: broadcast updated eligible progress
      // and let CLOSE_QUESTION_SCRIPT independently verify early closure inside Lua.
      if (result.action === "MARKED_LEFT" && result.status === ROOM_STATUS.QUESTION_ACTIVE) {
        const progress = await getEligibleProgress(targetRoomCode);
        io.to(socketRoom).emit("game:answer-submitted", {
          playerId: targetPlayerId,
          questionIndex: progress.questionIndex,
          answeredCount: progress.answeredCount,
          eligiblePlayers: progress.eligiblePlayers,
        });
        if (result.currentQuestion >= 0) {
          await tryCloseQuestion(io, targetRoomCode, result.currentQuestion);
        }
      }

      respondSuccess(socket, ack, { roomCode: targetRoomCode }, "Left room successfully");
    } catch (err) {
      respondError(socket, ack, err);
    }
  });

  // Unexpected disconnect: preserve player slot and mark offline ONLY if socket still matches activeSocketId
  socket.on("disconnect", async () => {
    limiters.clearSocket(socket.id);

    const player = socket.data?.player;
    if (!player || !player.roomCode || !player.playerId) {
      return;
    }

    try {
      const updatedLobby = await markPlayerDisconnected({
        roomCode: player.roomCode,
        playerId: player.playerId,
        socketId: socket.id,
      });

      if (updatedLobby) {
        io.to(getSocketRoomName(player.roomCode)).emit("room:updated", updatedLobby);
      }
    } catch (err) {
      // Avoid crashing on disconnect when Redis is temporarily unavailable
      console.error(
        `[RoomHandler] Failed to mark player disconnected (${player.playerId}):`,
        err?.message || err
      );
    }
  });
}

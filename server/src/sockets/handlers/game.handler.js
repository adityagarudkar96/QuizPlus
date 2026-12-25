import {
  advanceOrCompleteGame,
  startGame,
  submitAnswer,
} from "../../services/game.service.js";
import { AppError } from "../../utils/AppError.js";
import {
  validateNextQuestionPayload,
  validateStartGamePayload,
  validateSubmitAnswerPayload,
} from "../../validators/game.validator.js";

function toErrorPayload(err) {
  if (err instanceof AppError) {
    return {
      code: err.code || "INTERNAL_ERROR",
      message: err.message,
    };
  }
  console.error("[Socket.IO Game] Unexpected error:", err?.message || "Unknown error");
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

function requirePlayer(socket) {
  const player = socket.data?.player;
  if (!player || !player.playerId || !player.roomCode) {
    throw new AppError("Player session required", 401, "INVALID_SESSION");
  }
  return player;
}

function checkRateLimit(limiter, key, message) {
  const result = limiter.consume(key);
  if (!result.allowed) {
    throw new AppError(message, 429, "RATE_LIMITED");
  }
}

export function registerGameHandlers(io, socket, limiters) {
  // HOST: Start the quiz game from WAITING lobby
  socket.on("game:start", async (payload, ack) => {
    try {
      const host = requireHost(socket);
      const { roomCode } = validateStartGamePayload(payload);
      const data = await startGame(io, host.id, roomCode);
      respondSuccess(socket, ack, data, "Game started");
    } catch (err) {
      respondError(socket, ack, err);
    }
  });

  // PLAYER: Submit one answer for the active question before server deadline
  socket.on("game:submit-answer", async (payload, ack) => {
    try {
      checkRateLimit(
        limiters.gameSubmitAnswer,
        socket.id,
        "Too many answer submissions. Please wait a moment."
      );

      const player = requirePlayer(socket);
      const { roomCode, questionIndex, selectedOptionIndex } = validateSubmitAnswerPayload(payload);

      if (player.roomCode !== roomCode) {
        throw new AppError("You cannot submit answers to another room", 403, "FORBIDDEN");
      }

      const data = await submitAnswer(io, {
        roomCode,
        playerId: player.playerId,
        questionIndex,
        selectedOptionIndex,
      });

      respondSuccess(socket, ack, data, "Answer submitted successfully");
    } catch (err) {
      respondError(socket, ack, err);
    }
  });

  // HOST: Advance to the next question or complete the game from QUESTION_REVEAL
  socket.on("game:next-question", async (payload, ack) => {
    try {
      const host = requireHost(socket);
      const { roomCode, expectedQuestionIndex } = validateNextQuestionPayload(payload);
      const data = await advanceOrCompleteGame(io, host.id, roomCode, expectedQuestionIndex);
      const message =
        data.action === "COMPLETED" ? "Game completed" : "Advanced to next question";
      respondSuccess(socket, ack, data, message);
    } catch (err) {
      respondError(socket, ack, err);
    }
  });
}

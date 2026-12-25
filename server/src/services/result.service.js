import { env } from "../config/env.js";
import { requireRedisClient } from "../config/redis.js";
import { GameResult } from "../models/GameResult.js";
import { AppError } from "../utils/AppError.js";
import { getSocketRoomName } from "../utils/constants.js";
import { redisKeys } from "./room.service.js";

let recoveryInterval = null;
let isRecoverySweepRunning = false;

// Atomic Lua script: applies the 15-minute grace TTL to every completed-game Redis key
// ONLY when the room hash still holds the exact same gameId (protects reused room codes).
const APPLY_COMPLETED_GRACE_TTL_SCRIPT = `
local resultKey = KEYS[1]
local roomKey = KEYS[2]
local playersKey = KEYS[3]
local nicknamesKey = KEYS[4]
local sessionsKey = KEYS[5]
local questionsKey = KEYS[6]
local answersKey = KEYS[7]
local scoresKey = KEYS[8]
local statsKey = KEYS[9]
local roomCodeKey = KEYS[10]
local unpersistedKey = KEYS[11]

local gameId = ARGV[1]
local roomCode = ARGV[2]
local resultId = ARGV[3]
local persistedAtIso = ARGV[4]
local graceTtl = tonumber(ARGV[5])
local playerIdsJson = ARGV[6]

redis.call("HSET", resultKey,
  "persisted", "1",
  "resultId", resultId,
  "persistedAt", persistedAtIso,
  "lastError", ""
)
redis.call("EXPIRE", resultKey, graceTtl)
redis.call("ZREM", unpersistedKey, gameId)

local currentGameId = redis.call("HGET", roomKey, "gameId")
if currentGameId == gameId then
  redis.call("HSET", roomKey,
    "persisted", "1",
    "resultId", resultId,
    "updatedAt", persistedAtIso
  )

  local roomScopedKeys = {
    roomKey,
    playersKey,
    nicknamesKey,
    sessionsKey,
    questionsKey,
    answersKey,
    scoresKey,
    statsKey,
    roomCodeKey
  }

  for _, key in ipairs(roomScopedKeys) do
    if redis.call("EXISTS", key) == 1 then
      redis.call("EXPIRE", key, graceTtl)
    end
  end

  local ok, playerIds = pcall(cjson.decode, playerIdsJson)
  if ok and type(playerIds) == "table" then
    for _, pid in ipairs(playerIds) do
      if type(pid) == "string" and pid ~= "" then
        local sessionKey = "quizpulse:player:" .. pid .. ":session"
        local rawSession = redis.call("GET", sessionKey)
        if rawSession then
          local sok, sessionObj = pcall(cjson.decode, rawSession)
          if sok and type(sessionObj) == "table" and sessionObj.roomCode == roomCode then
            redis.call("EXPIRE", sessionKey, graceTtl)
          end
        end
      end
    end
  end

  return 1
end

return 0
`;

function parseJsonSafe(raw, fallback) {
  if (!raw || typeof raw !== "string") {
    return fallback;
  }
  try {
    return JSON.parse(raw);
  } catch {
    return fallback;
  }
}

function withTimeout(promise, timeoutMs, message) {
  let timerId;
  const timeoutPromise = new Promise((_, reject) => {
    timerId = setTimeout(() => {
      reject(new Error(message));
    }, timeoutMs);
    if (typeof timerId.unref === "function") {
      timerId.unref();
    }
  });

  return Promise.race([promise, timeoutPromise]).finally(() => {
    clearTimeout(timerId);
  });
}

export function computeRetryBackoffMs(attempts, baseMs = env.resultPersistRetryIntervalMs, maxMs = env.resultPersistMaxBackoffMs) {
  const safeAttempts = Math.max(1, Number(attempts) || 1);
  return Math.min(baseMs * 2 ** (safeAttempts - 1), maxMs);
}

export function formatResultSummary(doc) {
  return {
    id: String(doc._id),
    gameId: doc.gameId,
    roomCode: doc.roomCode,
    quizId: String(doc.quiz),
    quizTitle: doc.quizTitle || "",
    startedAt: doc.startedAt instanceof Date ? doc.startedAt.getTime() : new Date(doc.startedAt).getTime(),
    completedAt:
      doc.completedAt instanceof Date ? doc.completedAt.getTime() : new Date(doc.completedAt).getTime(),
    totalQuestions: doc.totalQuestions,
    totalPlayers: doc.totalPlayers,
  };
}

export function formatResultDetail(doc) {
  return {
    ...formatResultSummary(doc),
    players: Array.isArray(doc.players)
      ? doc.players.map((player) => ({
          playerId: player.playerId,
          nickname: player.nickname,
          score: player.score,
          correctAnswers: player.correctAnswers,
          wrongAnswers: player.wrongAnswers,
          unanswered: player.unanswered,
          rank: player.rank,
        }))
      : [],
  };
}

/**
 * Registers an immutable completed-game result snapshot in Redis and queues its `gameId`
 * in `quizpulse:games:unpersisted` so MongoDB failures or room-code reuse never lose results.
 */
export async function registerUnpersistedGameResult(snapshot) {
  const redis = requireRedisClient();
  const {
    gameId,
    roomCode,
    hostId,
    quizId,
    quizTitle,
    startedAt,
    completedAt,
    totalQuestions,
    totalPlayers,
    players,
  } = snapshot;

  const playerIds = players.map((p) => p.playerId);
  const resultKey = redisKeys.gameResult(gameId);
  const nowMs = Date.now();

  const pipeline = redis.pipeline();
  pipeline.hset(resultKey, {
    gameId,
    roomCode,
    hostId: String(hostId),
    quizId: String(quizId),
    quizTitle: quizTitle || "",
    startedAt: String(startedAt || completedAt),
    completedAt: String(completedAt),
    totalQuestions: String(totalQuestions),
    totalPlayers: String(totalPlayers),
    playersJson: JSON.stringify(players),
    playerIdsJson: JSON.stringify(playerIds),
    persisted: "0",
    resultId: "",
    attempts: "0",
    lastError: "",
  });
  pipeline.expire(resultKey, env.roomTtlSeconds);
  pipeline.zadd(redisKeys.unpersistedGames(), nowMs, gameId);
  await pipeline.exec();
}

async function applyGraceTtlAndMarkPersisted(snapshot, resultId) {
  const redis = requireRedisClient();
  const roomCode = snapshot.roomCode;
  const persistedAtIso = new Date().toISOString();

  const matchedCurrentRoom = await redis.eval(
    APPLY_COMPLETED_GRACE_TTL_SCRIPT,
    11,
    redisKeys.gameResult(snapshot.gameId),
    redisKeys.room(roomCode),
    redisKeys.players(roomCode),
    redisKeys.nicknames(roomCode),
    redisKeys.sessions(roomCode),
    redisKeys.questions(roomCode),
    redisKeys.answers(roomCode),
    redisKeys.scores(roomCode),
    redisKeys.stats(roomCode),
    redisKeys.roomCode(roomCode),
    redisKeys.unpersistedGames(),
    snapshot.gameId,
    roomCode,
    String(resultId),
    persistedAtIso,
    String(env.completedRoomTtlSeconds),
    snapshot.playerIdsJson || "[]"
  );

  return Number(matchedCurrentRoom) === 1;
}

/**
 * Idempotently persists a completed game from Redis into MongoDB `GameResult`.
 * Safe to invoke concurrently or repeatedly; unique `gameId` index guarantees no duplicates.
 */
export async function persistGameResult(io, gameId, { persistFn = null, timeoutMs = env.resultPersistTimeoutMs } = {}) {
  const redis = requireRedisClient();
  const resultKey = redisKeys.gameResult(gameId);
  const snapshot = await redis.hgetall(resultKey);

  if (!snapshot || !snapshot.gameId) {
    await redis.zrem(redisKeys.unpersistedGames(), gameId);
    return { persisted: false, missing: true };
  }

  // Already persisted: ensure unpersisted set is clean and grace TTL is applied
  if (snapshot.persisted === "1" && snapshot.resultId) {
    const matchedCurrentRoom = await applyGraceTtlAndMarkPersisted(snapshot, snapshot.resultId);
    return {
      persisted: true,
      alreadyPersisted: true,
      resultId: snapshot.resultId,
      gameId: snapshot.gameId,
      roomCode: snapshot.roomCode,
      matchedCurrentRoom,
    };
  }

  const players = parseJsonSafe(snapshot.playersJson, []).map((player) => ({
    playerId: String(player.playerId),
    nickname: String(player.nickname),
    score: Number(player.score) || 0,
    correctAnswers: Number(player.correctAnswers) || 0,
    wrongAnswers: Number(player.wrongAnswers) || 0,
    unanswered: Number(player.unanswered) || 0,
    rank: Number(player.rank) || 1,
  }));

  const insertDoc = {
    gameId: snapshot.gameId,
    roomCode: snapshot.roomCode,
    quiz: snapshot.quizId,
    quizTitle: snapshot.quizTitle || "",
    host: snapshot.hostId,
    startedAt: new Date(Number.parseInt(snapshot.startedAt, 10) || Date.now()),
    completedAt: new Date(Number.parseInt(snapshot.completedAt, 10) || Date.now()),
    totalQuestions: Number.parseInt(snapshot.totalQuestions, 10) || 1,
    totalPlayers: Number.parseInt(snapshot.totalPlayers, 10) || players.length,
    players,
  };

  try {
    const doUpsert = async () => {
      if (typeof persistFn === "function") {
        return persistFn(insertDoc);
      }

      try {
        return await GameResult.findOneAndUpdate(
          { gameId: insertDoc.gameId },
          { $setOnInsert: insertDoc },
          {
            upsert: true,
            returnDocument: "after",
            runValidators: true,
            maxTimeMS: timeoutMs,
          }
        ).lean();
      } catch (err) {
        // Concurrent upsert race on the unique gameId index: fetch the winning doc
        if (err?.code === 11000) {
          return GameResult.findOne({ gameId: insertDoc.gameId })
            .maxTimeMS(timeoutMs)
            .lean();
        }
        throw err;
      }
    };

    const saved = await withTimeout(
      doUpsert(),
      timeoutMs,
      `Result persistence timed out after ${timeoutMs}ms`
    );

    if (!saved || !saved._id) {
      throw new Error("Persistence verification failed: missing saved document ID");
    }

    const resultId = String(saved._id);
    const matchedCurrentRoom = await applyGraceTtlAndMarkPersisted(snapshot, resultId);

    // Notify connected clients only if the room still belongs to this gameId
    if (io && matchedCurrentRoom) {
      io.to(getSocketRoomName(snapshot.roomCode)).emit("game:result-persisted", {
        gameId: snapshot.gameId,
        roomCode: snapshot.roomCode,
        resultId,
        persisted: true,
      });
    }

    return {
      persisted: true,
      alreadyPersisted: false,
      resultId,
      gameId: snapshot.gameId,
      roomCode: snapshot.roomCode,
      matchedCurrentRoom,
    };
  } catch (err) {
    const errorMessage = (err?.message || "Unknown persistence error").slice(0, 200);
    const nextAttempts = (Number.parseInt(snapshot.attempts || "0", 10) || 0) + 1;
    const backoffMs = computeRetryBackoffMs(nextAttempts);
    const nextRetryAt = Date.now() + backoffMs;

    try {
      const pipeline = redis.pipeline();
      pipeline.hset(resultKey, {
        attempts: String(nextAttempts),
        lastError: errorMessage,
      });
      // Keep full TTL while unpersisted so clients never lose access during an outage
      pipeline.expire(resultKey, env.roomTtlSeconds);
      pipeline.zadd(redisKeys.unpersistedGames(), nextRetryAt, gameId);
      await pipeline.exec();
    } catch (redisErr) {
      console.error(
        `[ResultService] Failed to schedule retry for game ${gameId}:`,
        redisErr?.message || redisErr
      );
    }

    console.error(
      `[ResultService] Persistence failed for game ${gameId} (attempt ${nextAttempts}, next retry in ${backoffMs}ms): ${errorMessage}`
    );

    return {
      persisted: false,
      gameId,
      roomCode: snapshot.roomCode,
      attempts: nextAttempts,
      nextRetryAt,
      error: errorMessage,
    };
  }
}

/**
 * Sweeps due entries from `quizpulse:games:unpersisted` and retries persistence idempotently.
 */
export async function recoverUnpersistedResults(io, { nowMs = Date.now(), persistFn = null } = {}) {
  if (isRecoverySweepRunning) {
    return { skipped: true, processed: 0, succeeded: 0, failed: 0 };
  }

  let redis;
  try {
    redis = requireRedisClient();
  } catch {
    return { skipped: true, processed: 0, succeeded: 0, failed: 0 };
  }

  isRecoverySweepRunning = true;
  let processed = 0;
  let succeeded = 0;
  let failed = 0;

  try {
    const dueGameIds = await redis.zrangebyscore(
      redisKeys.unpersistedGames(),
      "-inf",
      nowMs,
      "LIMIT",
      0,
      50
    );

    for (const gameId of dueGameIds) {
      processed += 1;
      const outcome = await persistGameResult(io, gameId, { persistFn });
      if (outcome.persisted) {
        succeeded += 1;
      } else if (!outcome.missing) {
        failed += 1;
      }
    }

    return { skipped: false, processed, succeeded, failed };
  } finally {
    isRecoverySweepRunning = false;
  }
}

export function startPersistenceRecoveryLoop(io) {
  stopPersistenceRecoveryLoop();
  if (!io) {
    return;
  }

  recoveryInterval = setInterval(() => {
    recoverUnpersistedResults(io).catch((err) => {
      console.error("[ResultService] Persistence recovery sweep failed:", err?.message || err);
    });
  }, env.resultPersistRetryIntervalMs);

  if (typeof recoveryInterval.unref === "function") {
    recoveryInterval.unref();
  }
}

export function stopPersistenceRecoveryLoop() {
  if (recoveryInterval) {
    clearInterval(recoveryInterval);
    recoveryInterval = null;
  }
}

/**
 * Lists paginated completed results owned strictly by the authenticated host.
 */
export async function listResultsByHost(hostId, { page, limit }) {
  const skip = (page - 1) * limit;
  const [docs, total] = await Promise.all([
    GameResult.find({ host: hostId })
      .sort({ completedAt: -1, _id: -1 })
      .skip(skip)
      .limit(limit)
      .select("-players")
      .lean(),
    GameResult.countDocuments({ host: hostId }),
  ]);

  const totalPages = Math.max(1, Math.ceil(total / limit));
  return {
    results: docs.map(formatResultSummary),
    pagination: {
      page,
      limit,
      total,
      totalPages,
      hasNextPage: page < totalPages,
      hasPrevPage: page > 1,
    },
  };
}

/**
 * Returns full result detail strictly for the owning host.
 * Both missing results and other hosts' results return 404 RESULT_NOT_FOUND.
 */
export async function getResultById(hostId, resultId) {
  const doc = await GameResult.findOne({ _id: resultId, host: hostId }).lean();
  if (!doc) {
    throw new AppError("Result not found", 404, "RESULT_NOT_FOUND");
  }
  return formatResultDetail(doc);
}

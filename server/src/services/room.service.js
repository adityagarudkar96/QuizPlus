import crypto from "crypto";
import { env } from "../config/env.js";
import { requireRedisClient } from "../config/redis.js";
import { Quiz } from "../models/Quiz.js";
import { AppError } from "../utils/AppError.js";
import {
  INACTIVE_ROOM_STATUSES,
  MAX_PLAYERS,
  REDIS_PREFIX,
  ROOM_CODE_ALPHABET,
  ROOM_CODE_LENGTH,
  ROOM_CODE_MAX_RETRIES,
  ROOM_STATUS,
} from "../utils/constants.js";
import { getNormalizedNicknameKey } from "../validators/room.validator.js";

// Redis key helpers (all prefixed with quizpulse:)
export const redisKeys = Object.freeze({
  activeRooms: () => `${REDIS_PREFIX}rooms:active`,
  unpersistedGames: () => `${REDIS_PREFIX}games:unpersisted`,
  gameResult: (gameId) => `${REDIS_PREFIX}game:${gameId}:result`,
  roomCode: (code) => `${REDIS_PREFIX}roomcode:${code}`,
  room: (code) => `${REDIS_PREFIX}room:${code}`,
  players: (code) => `${REDIS_PREFIX}room:${code}:players`,
  nicknames: (code) => `${REDIS_PREFIX}room:${code}:nicknames`,
  sessions: (code) => `${REDIS_PREFIX}room:${code}:sessions`,
  questions: (code) => `${REDIS_PREFIX}room:${code}:questions`,
  answers: (code) => `${REDIS_PREFIX}room:${code}:answers`,
  scores: (code) => `${REDIS_PREFIX}room:${code}:scores`,
  stats: (code) => `${REDIS_PREFIX}room:${code}:stats`,
  playerSession: (playerId) => `${REDIS_PREFIX}player:${playerId}:session`,
  quizRooms: (quizId) => `${REDIS_PREFIX}quiz:${quizId}:rooms`,
});

// Atomic Lua scripts
const RELEASE_RESERVATION_SCRIPT = `
if redis.call("GET", KEYS[1]) == ARGV[1] then
  return redis.call("DEL", KEYS[1])
end
return 0
`;

const CREATE_ROOM_SCRIPT = `
local roomKey = KEYS[1]
local quizRoomsKey = KEYS[2]
local roomCodeKey = KEYS[3]

local roomCode = ARGV[1]
local hostId = ARGV[2]
local quizId = ARGV[3]
local quizTitle = ARGV[4]
local totalQuestions = ARGV[5]
local status = ARGV[6]
local createdAt = ARGV[7]
local ttl = tonumber(ARGV[8])
local reservationToken = ARGV[9]

if redis.call("GET", roomCodeKey) ~= reservationToken then
  return {"ERR", "RESERVATION_LOST"}
end

redis.call("HSET", roomKey,
  "roomCode", roomCode,
  "hostId", hostId,
  "quizId", quizId,
  "quizTitle", quizTitle,
  "totalQuestions", totalQuestions,
  "status", status,
  "currentQuestion", "-1",
  "createdAt", createdAt,
  "updatedAt", createdAt
)
redis.call("EXPIRE", roomKey, ttl)
redis.call("EXPIRE", roomCodeKey, ttl)
redis.call("SADD", quizRoomsKey, roomCode)

local qt = redis.call("TTL", quizRoomsKey)
if qt < ttl then
  redis.call("EXPIRE", quizRoomsKey, ttl)
end

return {"OK"}
`;

const REFRESH_ROOM_TTL_SCRIPT = `
local roomKey = KEYS[1]
local playersKey = KEYS[2]
local nicknamesKey = KEYS[3]
local sessionsKey = KEYS[4]
local roomCodeKey = KEYS[5]
local quizRoomsKey = KEYS[6]
local questionsKey = KEYS[7]
local answersKey = KEYS[8]
local scoresKey = KEYS[9]
local statsKey = KEYS[10]

local ttl = tonumber(ARGV[1])
local status = redis.call("HGET", roomKey, "status")
if not status or status == "CLOSED" then
  return 0
end

-- Do not extend TTLs back to active-room duration after a completed game is persisted
if status == "COMPLETED" and redis.call("HGET", roomKey, "persisted") == "1" then
  return 1
end

redis.call("EXPIRE", roomKey, ttl)
redis.call("EXPIRE", roomCodeKey, ttl)
if redis.call("EXISTS", playersKey) == 1 then
  redis.call("EXPIRE", playersKey, ttl)
end
if redis.call("EXISTS", nicknamesKey) == 1 then
  redis.call("EXPIRE", nicknamesKey, ttl)
end
if redis.call("EXISTS", sessionsKey) == 1 then
  redis.call("EXPIRE", sessionsKey, ttl)
end
if redis.call("EXISTS", questionsKey) == 1 then
  redis.call("EXPIRE", questionsKey, ttl)
end
if redis.call("EXISTS", answersKey) == 1 then
  redis.call("EXPIRE", answersKey, ttl)
end
if redis.call("EXISTS", scoresKey) == 1 then
  redis.call("EXPIRE", scoresKey, ttl)
end
if redis.call("EXISTS", statsKey) == 1 then
  redis.call("EXPIRE", statsKey, ttl)
end
if status ~= "COMPLETED" then
  local qt = redis.call("TTL", quizRoomsKey)
  if qt < ttl then
    redis.call("EXPIRE", quizRoomsKey, ttl)
  end
end
return 1
`;

const JOIN_ROOM_SCRIPT = `
local roomKey = KEYS[1]
local playersKey = KEYS[2]
local nicknamesKey = KEYS[3]
local sessionsKey = KEYS[4]
local playerSessionKey = KEYS[5]
local roomCodeKey = KEYS[6]
local quizRoomsKey = KEYS[7]

local maxPlayers = tonumber(ARGV[1])
local nicknameKey = ARGV[2]
local playerId = ARGV[3]
local playerJson = ARGV[4]
local sessionHash = ARGV[5]
local lookupJson = ARGV[6]
local roomTtl = tonumber(ARGV[7])
local sessionTtl = tonumber(ARGV[8])
local nowIso = ARGV[9]

local status = redis.call("HGET", roomKey, "status")
if not status or status == "CLOSED" then
  return {"ERR", "ROOM_NOT_FOUND"}
end

if status ~= "WAITING" then
  return {"ERR", "ROOM_NOT_JOINABLE"}
end

local playerCount = redis.call("HLEN", playersKey)
if playerCount >= maxPlayers then
  return {"ERR", "ROOM_FULL"}
end

if redis.call("SISMEMBER", nicknamesKey, nicknameKey) == 1 then
  return {"ERR", "NICKNAME_TAKEN"}
end

redis.call("HSET", playersKey, playerId, playerJson)
redis.call("SADD", nicknamesKey, nicknameKey)
redis.call("HSET", sessionsKey, playerId, sessionHash)
redis.call("SET", playerSessionKey, lookupJson, "EX", sessionTtl)
redis.call("HSET", roomKey, "updatedAt", nowIso)

redis.call("EXPIRE", roomKey, roomTtl)
redis.call("EXPIRE", playersKey, roomTtl)
redis.call("EXPIRE", nicknamesKey, roomTtl)
redis.call("EXPIRE", sessionsKey, roomTtl)
redis.call("EXPIRE", roomCodeKey, roomTtl)

local qt = redis.call("TTL", quizRoomsKey)
if qt < roomTtl then
  redis.call("EXPIRE", quizRoomsKey, roomTtl)
end

return {"OK", tostring(playerCount + 1)}
`;

const RECONNECT_PLAYER_SCRIPT = `
local roomKey = KEYS[1]
local playersKey = KEYS[2]
local nicknamesKey = KEYS[3]
local sessionsKey = KEYS[4]
local playerSessionKey = KEYS[5]
local roomCodeKey = KEYS[6]
local quizRoomsKey = KEYS[7]
local questionsKey = KEYS[8]
local answersKey = KEYS[9]
local scoresKey = KEYS[10]
local statsKey = KEYS[11]

local playerId = ARGV[1]
local expectedHash = ARGV[2]
local newSocketId = ARGV[3]
local roomTtl = tonumber(ARGV[4])
local sessionTtl = tonumber(ARGV[5])
local nowIso = ARGV[6]

local status = redis.call("HGET", roomKey, "status")
if not status or status == "CLOSED" then
  return {"ERR", "ROOM_NOT_FOUND"}
end

local storedHash = redis.call("HGET", sessionsKey, playerId)
if not storedHash or storedHash ~= expectedHash then
  return {"ERR", "INVALID_SESSION"}
end

local rawPlayer = redis.call("HGET", playersKey, playerId)
if not rawPlayer then
  return {"ERR", "INVALID_SESSION"}
end

local player = cjson.decode(rawPlayer)
if player.left == true then
  return {"ERR", "INVALID_SESSION"}
end

local previousSocketId = ""
if type(player.activeSocketId) == "string" then
  previousSocketId = player.activeSocketId
end

player.connected = true
player.activeSocketId = newSocketId

local updatedPlayerJson = cjson.encode(player)
redis.call("HSET", playersKey, playerId, updatedPlayerJson)
redis.call("HSET", roomKey, "updatedAt", nowIso)

local isPersistedCompleted = (status == "COMPLETED" and redis.call("HGET", roomKey, "persisted") == "1")
if not isPersistedCompleted then
  redis.call("EXPIRE", roomKey, roomTtl)
  redis.call("EXPIRE", playersKey, roomTtl)
  redis.call("EXPIRE", roomCodeKey, roomTtl)
  if redis.call("EXISTS", nicknamesKey) == 1 then
    redis.call("EXPIRE", nicknamesKey, roomTtl)
  end
  if redis.call("EXISTS", sessionsKey) == 1 then
    redis.call("EXPIRE", sessionsKey, roomTtl)
  end
  if redis.call("EXISTS", questionsKey) == 1 then
    redis.call("EXPIRE", questionsKey, roomTtl)
  end
  if redis.call("EXISTS", answersKey) == 1 then
    redis.call("EXPIRE", answersKey, roomTtl)
  end
  if redis.call("EXISTS", scoresKey) == 1 then
    redis.call("EXPIRE", scoresKey, roomTtl)
  end
  if redis.call("EXISTS", statsKey) == 1 then
    redis.call("EXPIRE", statsKey, roomTtl)
  end
  redis.call("EXPIRE", playerSessionKey, sessionTtl)
end

if status ~= "COMPLETED" then
  local qt = redis.call("TTL", quizRoomsKey)
  if qt < roomTtl then
    redis.call("EXPIRE", quizRoomsKey, roomTtl)
  end
end

return {"OK", previousSocketId, updatedPlayerJson, status}
`;

const LEAVE_ROOM_SCRIPT = `
local roomKey = KEYS[1]
local playersKey = KEYS[2]
local nicknamesKey = KEYS[3]
local sessionsKey = KEYS[4]
local playerSessionKey = KEYS[5]
local roomCodeKey = KEYS[6]
local quizRoomsKey = KEYS[7]
local questionsKey = KEYS[8]
local answersKey = KEYS[9]
local scoresKey = KEYS[10]
local statsKey = KEYS[11]

local playerId = ARGV[1]
local expectedHash = ARGV[2]
local roomTtl = tonumber(ARGV[3])
local nowIso = ARGV[4]

local status = redis.call("HGET", roomKey, "status")
if not status or status == "CLOSED" then
  return {"ERR", "ROOM_NOT_FOUND"}
end

local storedHash = redis.call("HGET", sessionsKey, playerId)
if not storedHash or storedHash ~= expectedHash then
  return {"ERR", "INVALID_SESSION"}
end

local rawPlayer = redis.call("HGET", playersKey, playerId)
if not rawPlayer then
  return {"ERR", "INVALID_SESSION"}
end

local player = cjson.decode(rawPlayer)
if player.left == true then
  return {"ERR", "INVALID_SESSION"}
end

local currentQuestion = redis.call("HGET", roomKey, "currentQuestion") or "-1"

if status == "COMPLETED" then
  -- Preserve all completed-room Redis records until TTL expiry
  return {"OK", "COMPLETED_NOOP", rawPlayer, tostring(redis.call("HLEN", playersKey)), status, currentQuestion}
end

if status == "WAITING" then
  redis.call("HDEL", playersKey, playerId)
  redis.call("HDEL", sessionsKey, playerId)
  redis.call("DEL", playerSessionKey)
  if type(player.nicknameKey) == "string" and player.nicknameKey ~= "" then
    redis.call("SREM", nicknamesKey, player.nicknameKey)
  end

  redis.call("HSET", roomKey, "updatedAt", nowIso)
  redis.call("EXPIRE", roomKey, roomTtl)
  redis.call("EXPIRE", roomCodeKey, roomTtl)
  if redis.call("EXISTS", playersKey) == 1 then
    redis.call("EXPIRE", playersKey, roomTtl)
  end
  if redis.call("EXISTS", nicknamesKey) == 1 then
    redis.call("EXPIRE", nicknamesKey, roomTtl)
  end
  if redis.call("EXISTS", sessionsKey) == 1 then
    redis.call("EXPIRE", sessionsKey, roomTtl)
  end

  local qt = redis.call("TTL", quizRoomsKey)
  if qt < roomTtl then
    redis.call("EXPIRE", quizRoomsKey, roomTtl)
  end

  return {"OK", "REMOVED", rawPlayer, tostring(redis.call("HLEN", playersKey)), status, currentQuestion}
end

-- In-game leave (QUESTION_ACTIVE / QUESTION_REVEAL):
-- Invalidate session token and mark player left while preserving scores, stats, and any existing answers.
player.connected = false
player.left = true
player.activeSocketId = cjson.null
local updatedJson = cjson.encode(player)

redis.call("HSET", playersKey, playerId, updatedJson)
redis.call("HDEL", sessionsKey, playerId)
redis.call("DEL", playerSessionKey)
redis.call("HSET", roomKey, "updatedAt", nowIso)

redis.call("EXPIRE", roomKey, roomTtl)
redis.call("EXPIRE", roomCodeKey, roomTtl)
if redis.call("EXISTS", playersKey) == 1 then
  redis.call("EXPIRE", playersKey, roomTtl)
end
if redis.call("EXISTS", nicknamesKey) == 1 then
  redis.call("EXPIRE", nicknamesKey, roomTtl)
end
if redis.call("EXISTS", sessionsKey) == 1 then
  redis.call("EXPIRE", sessionsKey, roomTtl)
end
if redis.call("EXISTS", questionsKey) == 1 then
  redis.call("EXPIRE", questionsKey, roomTtl)
end
if redis.call("EXISTS", answersKey) == 1 then
  redis.call("EXPIRE", answersKey, roomTtl)
end
if redis.call("EXISTS", scoresKey) == 1 then
  redis.call("EXPIRE", scoresKey, roomTtl)
end
if redis.call("EXISTS", statsKey) == 1 then
  redis.call("EXPIRE", statsKey, roomTtl)
end

local qt = redis.call("TTL", quizRoomsKey)
if qt < roomTtl then
  redis.call("EXPIRE", quizRoomsKey, roomTtl)
end

return {"OK", "MARKED_LEFT", updatedJson, tostring(redis.call("HLEN", playersKey)), status, currentQuestion}
`;

const MARK_DISCONNECTED_SCRIPT = `
local roomKey = KEYS[1]
local playersKey = KEYS[2]
local nicknamesKey = KEYS[3]
local sessionsKey = KEYS[4]
local roomCodeKey = KEYS[5]
local quizRoomsKey = KEYS[6]
local questionsKey = KEYS[7]
local answersKey = KEYS[8]
local scoresKey = KEYS[9]
local statsKey = KEYS[10]

local playerId = ARGV[1]
local socketId = ARGV[2]
local roomTtl = tonumber(ARGV[3])
local nowIso = ARGV[4]

local status = redis.call("HGET", roomKey, "status")
if not status or status == "CLOSED" then
  return {"NOOP"}
end

local rawPlayer = redis.call("HGET", playersKey, playerId)
if not rawPlayer then
  return {"NOOP"}
end

local player = cjson.decode(rawPlayer)
if player.activeSocketId ~= socketId or player.left == true then
  return {"NOOP"}
end

player.connected = false
player.activeSocketId = cjson.null

local updatedJson = cjson.encode(player)
redis.call("HSET", playersKey, playerId, updatedJson)
redis.call("HSET", roomKey, "updatedAt", nowIso)

local isPersistedCompleted = (status == "COMPLETED" and redis.call("HGET", roomKey, "persisted") == "1")
if not isPersistedCompleted then
  redis.call("EXPIRE", roomKey, roomTtl)
  redis.call("EXPIRE", playersKey, roomTtl)
  redis.call("EXPIRE", roomCodeKey, roomTtl)
  if redis.call("EXISTS", nicknamesKey) == 1 then
    redis.call("EXPIRE", nicknamesKey, roomTtl)
  end
  if redis.call("EXISTS", sessionsKey) == 1 then
    redis.call("EXPIRE", sessionsKey, roomTtl)
  end
  if redis.call("EXISTS", questionsKey) == 1 then
    redis.call("EXPIRE", questionsKey, roomTtl)
  end
  if redis.call("EXISTS", answersKey) == 1 then
    redis.call("EXPIRE", answersKey, roomTtl)
  end
  if redis.call("EXISTS", scoresKey) == 1 then
    redis.call("EXPIRE", scoresKey, roomTtl)
  end
  if redis.call("EXISTS", statsKey) == 1 then
    redis.call("EXPIRE", statsKey, roomTtl)
  end
end

if status ~= "COMPLETED" then
  local qt = redis.call("TTL", quizRoomsKey)
  if qt < roomTtl then
    redis.call("EXPIRE", quizRoomsKey, roomTtl)
  end
end

return {"OK", updatedJson}
`;

const CLOSE_ROOM_SCRIPT = `
local roomKey = KEYS[1]
local playersKey = KEYS[2]

local hostId = ARGV[1]
local nowIso = ARGV[2]

local status = redis.call("HGET", roomKey, "status")
if not status or status == "CLOSED" then
  return {"ERR", "ROOM_NOT_FOUND"}
end

local ownerId = redis.call("HGET", roomKey, "hostId")
if ownerId ~= hostId then
  return {"ERR", "FORBIDDEN"}
end

if status ~= "WAITING" then
  return {"ERR", "INVALID_GAME_STATE"}
end

redis.call("HSET", roomKey, "status", "CLOSED", "updatedAt", nowIso)
local quizId = redis.call("HGET", roomKey, "quizId") or ""
local playerIds = redis.call("HKEYS", playersKey)

return {"OK", quizId, playerIds}
`;

function generateRoomCode() {
  let code = "";
  for (let i = 0; i < ROOM_CODE_LENGTH; i += 1) {
    code += ROOM_CODE_ALPHABET[crypto.randomInt(0, ROOM_CODE_ALPHABET.length)];
  }
  return code;
}

export function hashSessionToken(token) {
  return crypto.createHash("sha256").update(token, "utf8").digest("hex");
}

function constantTimeHexEqual(a, b) {
  if (typeof a !== "string" || typeof b !== "string" || a.length !== b.length) {
    return false;
  }
  const bufA = Buffer.from(a, "hex");
  const bufB = Buffer.from(b, "hex");
  if (bufA.length !== bufB.length || bufA.length === 0) {
    return false;
  }
  return crypto.timingSafeEqual(bufA, bufB);
}

export function formatPublicPlayer(record) {
  return {
    playerId: record.playerId,
    nickname: record.nickname,
    connected: Boolean(record.connected),
    left: Boolean(record.left),
  };
}

export function parsePlayerRecords(rawMap) {
  if (!rawMap || typeof rawMap !== "object") {
    return [];
  }
  const players = [];
  for (const raw of Object.values(rawMap)) {
    try {
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed.playerId === "string") {
        players.push(parsed);
      }
    } catch {
      // Skip malformed entries safely
    }
  }
  players.sort((a, b) => {
    const tA = Date.parse(a.joinedAt || "") || 0;
    const tB = Date.parse(b.joinedAt || "") || 0;
    if (tA !== tB) {
      return tA - tB;
    }
    return a.playerId.localeCompare(b.playerId);
  });
  return players;
}

async function releaseReservationIfOwned(redis, roomCode, reservationToken) {
  if (!roomCode || !reservationToken) {
    return;
  }
  try {
    await redis.eval(RELEASE_RESERVATION_SCRIPT, 1, redisKeys.roomCode(roomCode), reservationToken);
  } catch (err) {
    console.error("[RoomService] Failed to release room code reservation:", err?.message || err);
  }
}

async function reserveUniqueRoomCode(redis, ttlSeconds) {
  for (let attempt = 0; attempt < ROOM_CODE_MAX_RETRIES; attempt += 1) {
    const roomCode = generateRoomCode();
    const reservationToken = crypto.randomBytes(16).toString("hex");
    const result = await redis.set(
      redisKeys.roomCode(roomCode),
      reservationToken,
      "EX",
      ttlSeconds,
      "NX"
    );
    if (result === "OK") {
      return { roomCode, reservationToken };
    }
  }
  throw new AppError(
    "Unable to generate a unique room code. Please try again.",
    503,
    "INTERNAL_ERROR"
  );
}

/**
 * Checks whether a quiz is currently referenced by any active Redis room
 * (`WAITING` or any in-progress state). Cleans stale/closed/completed references.
 * Fails safely with 503 REDIS_UNAVAILABLE when Redis cannot be checked.
 */
export async function isQuizInActiveGame(quizId) {
  const redis = requireRedisClient();
  const normalizedQuizId = String(quizId);
  const quizRoomsKey = redisKeys.quizRooms(normalizedQuizId);
  const roomCodes = await redis.smembers(quizRoomsKey);

  if (!roomCodes || roomCodes.length === 0) {
    return false;
  }

  const pipeline = redis.pipeline();
  for (const code of roomCodes) {
    pipeline.hget(redisKeys.room(code), "status");
  }
  const results = await pipeline.exec();

  if (!results) {
    throw new AppError(
      "Real-time game state service is temporarily unavailable",
      503,
      "REDIS_UNAVAILABLE"
    );
  }

  const staleCodes = [];
  let hasActiveRoom = false;

  for (let i = 0; i < roomCodes.length; i += 1) {
    const [err, status] = results[i] || [];
    if (err) {
      throw new AppError(
        "Real-time game state service is temporarily unavailable",
        503,
        "REDIS_UNAVAILABLE"
      );
    }

    if (!status || INACTIVE_ROOM_STATUSES.has(status)) {
      staleCodes.push(roomCodes[i]);
    } else {
      hasActiveRoom = true;
    }
  }

  if (staleCodes.length > 0) {
    await redis.srem(quizRoomsKey, ...staleCodes);
  }

  return hasActiveRoom;
}

export async function getRoomLobbyState(roomCode) {
  const redis = requireRedisClient();
  const [roomData, rawPlayers] = await Promise.all([
    redis.hgetall(redisKeys.room(roomCode)),
    redis.hgetall(redisKeys.players(roomCode)),
  ]);

  if (!roomData || !roomData.status || roomData.status === ROOM_STATUS.CLOSED) {
    throw new AppError("Room not found", 404, "ROOM_NOT_FOUND");
  }

  const records = parsePlayerRecords(rawPlayers);
  const players = records.map(formatPublicPlayer);
  const eligiblePlayers = records.filter((p) => !p.left).length;

  return {
    roomCode: roomData.roomCode || roomCode,
    quizId: roomData.quizId,
    quizTitle: roomData.quizTitle || "",
    totalQuestions: Number.parseInt(roomData.totalQuestions || "0", 10) || 0,
    currentQuestion: Number.parseInt(roomData.currentQuestion ?? "-1", 10),
    status: roomData.status,
    players,
    playerCount: players.length,
    totalPlayers: players.length,
    eligiblePlayers,
    maxPlayers: MAX_PLAYERS,
  };
}

export async function createRoom(hostId, quizId) {
  const quiz = await Quiz.findOne({ _id: quizId, createdBy: hostId })
    .select("title questions")
    .lean();

  if (!quiz) {
    throw new AppError("Quiz not found", 404, "QUIZ_NOT_FOUND");
  }

  const questionCount = Array.isArray(quiz.questions) ? quiz.questions.length : 0;
  if (questionCount < 1) {
    throw new AppError(
      "Quiz must contain at least one question before creating a room",
      400,
      "QUIZ_EMPTY"
    );
  }

  const redis = requireRedisClient();
  const { roomCode, reservationToken } = await reserveUniqueRoomCode(redis, env.roomTtlSeconds);
  const nowIso = new Date().toISOString();

  try {
    const result = await redis.eval(
      CREATE_ROOM_SCRIPT,
      3,
      redisKeys.room(roomCode),
      redisKeys.quizRooms(quizId),
      redisKeys.roomCode(roomCode),
      roomCode,
      String(hostId),
      String(quizId),
      quiz.title,
      String(questionCount),
      ROOM_STATUS.WAITING,
      nowIso,
      String(env.roomTtlSeconds),
      reservationToken
    );

    if (!Array.isArray(result) || result[0] !== "OK") {
      throw new AppError("Failed to create room. Please try again.", 500, "INTERNAL_ERROR");
    }

    return {
      roomCode,
      quizId: String(quizId),
      quizTitle: quiz.title,
      totalQuestions: questionCount,
      status: ROOM_STATUS.WAITING,
      players: [],
      playerCount: 0,
      maxPlayers: MAX_PLAYERS,
    };
  } catch (err) {
    await releaseReservationIfOwned(redis, roomCode, reservationToken);
    throw err;
  }
}

export async function rejoinHostRoom(hostId, roomCode) {
  const redis = requireRedisClient();
  const roomData = await redis.hgetall(redisKeys.room(roomCode));

  if (!roomData || !roomData.status || roomData.status === ROOM_STATUS.CLOSED) {
    throw new AppError("Room not found", 404, "ROOM_NOT_FOUND");
  }

  if (roomData.hostId !== String(hostId)) {
    throw new AppError("You do not own this room", 403, "FORBIDDEN");
  }

  await redis.eval(
    REFRESH_ROOM_TTL_SCRIPT,
    10,
    redisKeys.room(roomCode),
    redisKeys.players(roomCode),
    redisKeys.nicknames(roomCode),
    redisKeys.sessions(roomCode),
    redisKeys.roomCode(roomCode),
    redisKeys.quizRooms(roomData.quizId),
    redisKeys.questions(roomCode),
    redisKeys.answers(roomCode),
    redisKeys.scores(roomCode),
    redisKeys.stats(roomCode),
    String(env.roomTtlSeconds)
  );

  return getRoomLobbyState(roomCode);
}

export async function joinRoom({ roomCode, nickname, socketId }) {
  const redis = requireRedisClient();
  const [quizId, status] = await redis.hmget(redisKeys.room(roomCode), "quizId", "status");

  if (!status || !quizId || status === ROOM_STATUS.CLOSED) {
    throw new AppError("Room not found", 404, "ROOM_NOT_FOUND");
  }

  if (status !== ROOM_STATUS.WAITING) {
    throw new AppError("Room is no longer accepting new players", 409, "ROOM_NOT_JOINABLE");
  }

  const playerId = `player_${crypto.randomUUID()}`;
  const sessionToken = crypto.randomBytes(32).toString("base64url");
  const sessionHash = hashSessionToken(sessionToken);
  const nicknameKey = getNormalizedNicknameKey(nickname);
  const nowIso = new Date().toISOString();

  const playerRecord = {
    playerId,
    nickname,
    nicknameKey,
    connected: true,
    activeSocketId: socketId,
    joinedAt: nowIso,
  };

  const lookupPayload = JSON.stringify({ roomCode, playerId });

  const result = await redis.eval(
    JOIN_ROOM_SCRIPT,
    7,
    redisKeys.room(roomCode),
    redisKeys.players(roomCode),
    redisKeys.nicknames(roomCode),
    redisKeys.sessions(roomCode),
    redisKeys.playerSession(playerId),
    redisKeys.roomCode(roomCode),
    redisKeys.quizRooms(quizId),
    String(MAX_PLAYERS),
    nicknameKey,
    playerId,
    JSON.stringify(playerRecord),
    sessionHash,
    lookupPayload,
    String(env.roomTtlSeconds),
    String(env.playerSessionTtlSeconds),
    nowIso
  );

  if (!Array.isArray(result) || result[0] !== "OK") {
    const code = result?.[1];
    if (code === "ROOM_NOT_FOUND") {
      throw new AppError("Room not found", 404, "ROOM_NOT_FOUND");
    }
    if (code === "ROOM_NOT_JOINABLE") {
      throw new AppError("Room is no longer accepting new players", 409, "ROOM_NOT_JOINABLE");
    }
    if (code === "ROOM_FULL") {
      throw new AppError("This room is full (maximum 100 players)", 409, "ROOM_FULL");
    }
    if (code === "NICKNAME_TAKEN") {
      throw new AppError("That nickname is already taken in this room", 409, "NICKNAME_TAKEN");
    }
    throw new AppError("Unable to join room", 500, "INTERNAL_ERROR");
  }

  const lobby = await getRoomLobbyState(roomCode);

  return {
    playerId,
    sessionToken,
    roomCode,
    nickname,
    status: lobby.status,
    player: formatPublicPlayer(playerRecord),
    lobby,
  };
}

export async function verifyPlayerSession({ roomCode, playerId, sessionToken }) {
  const redis = requireRedisClient();
  const [rawLookup, storedHash, quizId] = await Promise.all([
    redis.get(redisKeys.playerSession(playerId)),
    redis.hget(redisKeys.sessions(roomCode), playerId),
    redis.hget(redisKeys.room(roomCode), "quizId"),
  ]);

  if (!rawLookup || !storedHash || !quizId) {
    throw new AppError("Player session is invalid or expired", 401, "INVALID_SESSION");
  }

  let lookup;
  try {
    lookup = JSON.parse(rawLookup);
  } catch {
    throw new AppError("Player session is invalid or expired", 401, "INVALID_SESSION");
  }

  if (lookup.roomCode !== roomCode || lookup.playerId !== playerId) {
    throw new AppError("Player session is invalid or expired", 401, "INVALID_SESSION");
  }

  const presentedHash = hashSessionToken(sessionToken);
  if (!constantTimeHexEqual(storedHash, presentedHash)) {
    throw new AppError("Player session is invalid or expired", 401, "INVALID_SESSION");
  }

  return { expectedHash: storedHash, quizId };
}

export async function reconnectPlayer({ roomCode, playerId, sessionToken, socketId }) {
  const redis = requireRedisClient();
  const { expectedHash, quizId } = await verifyPlayerSession({ roomCode, playerId, sessionToken });
  const nowIso = new Date().toISOString();

  const result = await redis.eval(
    RECONNECT_PLAYER_SCRIPT,
    11,
    redisKeys.room(roomCode),
    redisKeys.players(roomCode),
    redisKeys.nicknames(roomCode),
    redisKeys.sessions(roomCode),
    redisKeys.playerSession(playerId),
    redisKeys.roomCode(roomCode),
    redisKeys.quizRooms(quizId),
    redisKeys.questions(roomCode),
    redisKeys.answers(roomCode),
    redisKeys.scores(roomCode),
    redisKeys.stats(roomCode),
    playerId,
    expectedHash,
    socketId,
    String(env.roomTtlSeconds),
    String(env.playerSessionTtlSeconds),
    nowIso
  );

  if (!Array.isArray(result) || result[0] !== "OK") {
    const code = result?.[1];
    if (code === "ROOM_NOT_FOUND") {
      throw new AppError("Room not found", 404, "ROOM_NOT_FOUND");
    }
    throw new AppError("Player session is invalid or expired", 401, "INVALID_SESSION");
  }

  const previousSocketId = result[1] || "";
  const updatedRecord = JSON.parse(result[2]);
  const lobby = await getRoomLobbyState(roomCode);

  return {
    playerId: updatedRecord.playerId,
    roomCode,
    nickname: updatedRecord.nickname,
    status: lobby.status,
    previousSocketId: previousSocketId && previousSocketId !== socketId ? previousSocketId : null,
    player: formatPublicPlayer(updatedRecord),
    expectedHash,
    lobby,
  };
}

export async function leaveRoom({ roomCode, playerId, sessionHash }) {
  const redis = requireRedisClient();
  const quizId = await redis.hget(redisKeys.room(roomCode), "quizId");
  if (!quizId) {
    throw new AppError("Room not found", 404, "ROOM_NOT_FOUND");
  }

  const nowIso = new Date().toISOString();
  const result = await redis.eval(
    LEAVE_ROOM_SCRIPT,
    11,
    redisKeys.room(roomCode),
    redisKeys.players(roomCode),
    redisKeys.nicknames(roomCode),
    redisKeys.sessions(roomCode),
    redisKeys.playerSession(playerId),
    redisKeys.roomCode(roomCode),
    redisKeys.quizRooms(quizId),
    redisKeys.questions(roomCode),
    redisKeys.answers(roomCode),
    redisKeys.scores(roomCode),
    redisKeys.stats(roomCode),
    playerId,
    sessionHash,
    String(env.roomTtlSeconds),
    nowIso
  );

  if (!Array.isArray(result) || result[0] !== "OK") {
    const code = result?.[1];
    if (code === "ROOM_NOT_FOUND") {
      throw new AppError("Room not found", 404, "ROOM_NOT_FOUND");
    }
    throw new AppError("Player session is invalid or expired", 401, "INVALID_SESSION");
  }

  const action = result[1];
  const updatedRecord = JSON.parse(result[2]);
  const status = result[4] || ROOM_STATUS.WAITING;
  const currentQuestion = Number.parseInt(result[5] ?? "-1", 10);
  const lobby = await getRoomLobbyState(roomCode);

  return {
    action,
    status,
    currentQuestion,
    player: formatPublicPlayer(updatedRecord),
    lobby,
  };
}

export async function markPlayerDisconnected({ roomCode, playerId, socketId }) {
  const redis = requireRedisClient();
  const quizId = await redis.hget(redisKeys.room(roomCode), "quizId");
  if (!quizId) {
    return null;
  }

  const nowIso = new Date().toISOString();
  const result = await redis.eval(
    MARK_DISCONNECTED_SCRIPT,
    10,
    redisKeys.room(roomCode),
    redisKeys.players(roomCode),
    redisKeys.nicknames(roomCode),
    redisKeys.sessions(roomCode),
    redisKeys.roomCode(roomCode),
    redisKeys.quizRooms(quizId),
    redisKeys.questions(roomCode),
    redisKeys.answers(roomCode),
    redisKeys.scores(roomCode),
    redisKeys.stats(roomCode),
    playerId,
    socketId,
    String(env.roomTtlSeconds),
    nowIso
  );

  if (!Array.isArray(result) || result[0] !== "OK") {
    return null;
  }

  try {
    return await getRoomLobbyState(roomCode);
  } catch {
    return null;
  }
}

/**
 * Step 1 of room closure: atomically verify ownership + WAITING status,
 * flip status to CLOSED (immediately blocking new joins), and return snapshot.
 */
export async function markRoomClosed(hostId, roomCode) {
  const redis = requireRedisClient();
  const nowIso = new Date().toISOString();

  const result = await redis.eval(
    CLOSE_ROOM_SCRIPT,
    2,
    redisKeys.room(roomCode),
    redisKeys.players(roomCode),
    String(hostId),
    nowIso
  );

  if (!Array.isArray(result) || result[0] !== "OK") {
    const code = result?.[1];
    if (code === "ROOM_NOT_FOUND") {
      throw new AppError("Room not found", 404, "ROOM_NOT_FOUND");
    }
    if (code === "FORBIDDEN") {
      throw new AppError("You do not own this room", 403, "FORBIDDEN");
    }
    if (code === "INVALID_GAME_STATE") {
      throw new AppError("Only waiting rooms can be closed", 409, "INVALID_GAME_STATE");
    }
    throw new AppError("Unable to close room", 500, "INTERNAL_ERROR");
  }

  const quizId = result[1] || "";
  const playerIds = Array.isArray(result[2]) ? result[2] : [];

  return { roomCode, quizId, playerIds };
}

/**
 * Step 2 of room closure: delete room/player/session/nickname/lookup keys
 * and remove the room code from the quiz's active-room Set.
 */
export async function cleanupClosedRoom({ roomCode, quizId, playerIds }) {
  const redis = requireRedisClient();
  const keysToDelete = [
    redisKeys.room(roomCode),
    redisKeys.players(roomCode),
    redisKeys.nicknames(roomCode),
    redisKeys.sessions(roomCode),
    redisKeys.questions(roomCode),
    redisKeys.answers(roomCode),
    redisKeys.scores(roomCode),
    redisKeys.stats(roomCode),
    redisKeys.roomCode(roomCode),
    ...playerIds.map((playerId) => redisKeys.playerSession(playerId)),
  ];

  const pipeline = redis.pipeline();
  if (keysToDelete.length > 0) {
    pipeline.del(...keysToDelete);
  }
  pipeline.srem(redisKeys.activeRooms(), roomCode);
  if (quizId) {
    pipeline.srem(redisKeys.quizRooms(quizId), roomCode);
  }
  await pipeline.exec();
}

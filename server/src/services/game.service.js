import crypto from "crypto";
import { env } from "../config/env.js";
import { requireRedisClient } from "../config/redis.js";
import { Quiz } from "../models/Quiz.js";
import { AppError } from "../utils/AppError.js";
import {
  OPTION_COUNT,
  POINTS_CORRECT,
  POINTS_INCORRECT,
  POINTS_UNANSWERED,
  REDIS_PREFIX,
  ROOM_STATUS,
  TIMER_HEARTBEAT_MS,
  getSocketRoomName,
} from "../utils/constants.js";
import { persistGameResult } from "./result.service.js";
import {
  formatPublicPlayer,
  parsePlayerRecords,
  redisKeys,
} from "./room.service.js";

// Active per-room timers in this single backend instance
// Map<roomCode, { closeTimeout, heartbeatInterval, endsAt, questionIndex }>
const roomTimers = new Map();

// ---------------------------------------------------------------------------
// Atomic Lua Scripts
// ---------------------------------------------------------------------------

const START_GAME_SCRIPT = `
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
local activeRoomsKey = KEYS[11]

local roomCode = ARGV[1]
local hostId = ARGV[2]
local questionsJson = ARGV[3]
local totalQuestions = ARGV[4]
local firstTimeLimitMs = tonumber(ARGV[5])
local nowMs = tonumber(ARGV[6])
local nowIso = ARGV[7]
local roomTtl = tonumber(ARGV[8])
local gameId = ARGV[9]
local quizTitle = ARGV[10]

local status = redis.call("HGET", roomKey, "status")
if not status or status == "CLOSED" then
  return {"ERR", "ROOM_NOT_FOUND"}
end

local ownerId = redis.call("HGET", roomKey, "hostId")
if ownerId ~= hostId then
  return {"ERR", "FORBIDDEN"}
end

if status == "COMPLETED" then
  return {"ERR", "GAME_COMPLETED"}
end

if status ~= "WAITING" then
  return {"ERR", "GAME_ALREADY_STARTED"}
end

local playerPairs = redis.call("HGETALL", playersKey)
local totalPlayers = 0
local eligiblePlayers = 0
local defaultStatsJson = cjson.encode({ correct = 0, wrong = 0, unanswered = 0 })

redis.call("DEL", answersKey)
redis.call("DEL", scoresKey)
redis.call("DEL", statsKey)

for i = 1, #playerPairs, 2 do
  local playerId = playerPairs[i]
  local rawPlayer = playerPairs[i + 1]
  totalPlayers = totalPlayers + 1
  local ok, player = pcall(cjson.decode, rawPlayer)
  if ok and type(player) == "table" and player.left ~= true then
    eligiblePlayers = eligiblePlayers + 1
  end
  redis.call("ZADD", scoresKey, 0, playerId)
  redis.call("HSET", statsKey, playerId, defaultStatsJson)
end

if eligiblePlayers < 1 then
  redis.call("DEL", scoresKey)
  redis.call("DEL", statsKey)
  return {"ERR", "INVALID_GAME_STATE"}
end

local endsAtMs = nowMs + firstTimeLimitMs

redis.call("SET", questionsKey, questionsJson, "EX", roomTtl)
redis.call("HSET", roomKey,
  "gameId", gameId,
  "quizTitle", quizTitle,
  "status", "QUESTION_ACTIVE",
  "currentQuestion", "0",
  "totalQuestions", totalQuestions,
  "startedAt", tostring(nowMs),
  "questionStartedAt", tostring(nowMs),
  "questionEndsAt", tostring(endsAtMs),
  "persisted", "0",
  "resultId", "",
  "updatedAt", nowIso
)
redis.call("HDEL", roomKey, "questionClosedAt", "completedAt")
redis.call("SADD", activeRoomsKey, roomCode)

redis.call("EXPIRE", roomKey, roomTtl)
redis.call("EXPIRE", playersKey, roomTtl)
redis.call("EXPIRE", roomCodeKey, roomTtl)
redis.call("EXPIRE", scoresKey, roomTtl)
redis.call("EXPIRE", statsKey, roomTtl)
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

return {"OK", tostring(nowMs), tostring(endsAtMs), tostring(eligiblePlayers), tostring(totalPlayers)}
`;

const SUBMIT_ANSWER_SCRIPT = `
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
local expectedQuestionIndex = tonumber(ARGV[2])
local selectedOptionIndex = tonumber(ARGV[3])
local optionCount = tonumber(ARGV[4])
local nowMs = tonumber(ARGV[5])
local nowIso = ARGV[6]
local roomTtl = tonumber(ARGV[7])

local status = redis.call("HGET", roomKey, "status")
if not status or status == "CLOSED" then
  return {"ERR", "ROOM_NOT_FOUND"}
end

if status == "WAITING" then
  return {"ERR", "GAME_NOT_STARTED"}
end

if status == "COMPLETED" then
  return {"ERR", "GAME_COMPLETED"}
end

if status == "QUESTION_REVEAL" then
  return {"ERR", "ANSWER_EXPIRED"}
end

if status ~= "QUESTION_ACTIVE" then
  return {"ERR", "INVALID_GAME_STATE"}
end

local currentQuestion = tonumber(redis.call("HGET", roomKey, "currentQuestion") or "-1")
if currentQuestion ~= expectedQuestionIndex then
  return {"ERR", "INVALID_QUESTION"}
end

local rawPlayer = redis.call("HGET", playersKey, playerId)
if not rawPlayer then
  return {"ERR", "INVALID_SESSION"}
end

local ok, player = pcall(cjson.decode, rawPlayer)
if not ok or type(player) ~= "table" or player.left == true then
  return {"ERR", "INVALID_SESSION"}
end

if not selectedOptionIndex or selectedOptionIndex < 0 or selectedOptionIndex >= optionCount or math.floor(selectedOptionIndex) ~= selectedOptionIndex then
  return {"ERR", "INVALID_ANSWER"}
end

local questionEndsAt = tonumber(redis.call("HGET", roomKey, "questionEndsAt") or "0")
if nowMs >= questionEndsAt then
  return {"ERR", "ANSWER_EXPIRED", tostring(currentQuestion)}
end

if redis.call("HEXISTS", answersKey, playerId) == 1 then
  return {"ERR", "ALREADY_ANSWERED"}
end

redis.call("HSET", answersKey, playerId, tostring(selectedOptionIndex))
redis.call("HSET", roomKey, "updatedAt", nowIso)

-- Recalculate eligible progress counts
local playerPairs = redis.call("HGETALL", playersKey)
local totalPlayers = 0
local eligiblePlayers = 0
local answeredEligible = 0

for i = 1, #playerPairs, 2 do
  local pid = playerPairs[i]
  local pjson = playerPairs[i + 1]
  totalPlayers = totalPlayers + 1
  local pok, p = pcall(cjson.decode, pjson)
  if pok and type(p) == "table" and p.left ~= true then
    eligiblePlayers = eligiblePlayers + 1
    if redis.call("HEXISTS", answersKey, pid) == 1 then
      answeredEligible = answeredEligible + 1
    end
  end
end

redis.call("EXPIRE", roomKey, roomTtl)
redis.call("EXPIRE", playersKey, roomTtl)
redis.call("EXPIRE", roomCodeKey, roomTtl)
redis.call("EXPIRE", answersKey, roomTtl)
if redis.call("EXISTS", nicknamesKey) == 1 then
  redis.call("EXPIRE", nicknamesKey, roomTtl)
end
if redis.call("EXISTS", sessionsKey) == 1 then
  redis.call("EXPIRE", sessionsKey, roomTtl)
end
if redis.call("EXISTS", questionsKey) == 1 then
  redis.call("EXPIRE", questionsKey, roomTtl)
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

return {"OK", tostring(answeredEligible), tostring(eligiblePlayers), tostring(totalPlayers)}
`;

const CLOSE_QUESTION_SCRIPT = `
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
local activeRoomsKey = KEYS[11]

local roomCode = ARGV[1]
local expectedQuestionIndex = tonumber(ARGV[2])
local nowMs = tonumber(ARGV[3])
local nowIso = ARGV[4]
local roomTtl = tonumber(ARGV[5])
local pointsCorrect = tonumber(ARGV[6])

local status = redis.call("HGET", roomKey, "status")
if not status or status ~= "QUESTION_ACTIVE" then
  return {"NOOP", status or "MISSING"}
end

local currentQuestion = tonumber(redis.call("HGET", roomKey, "currentQuestion") or "-1")
if currentQuestion ~= expectedQuestionIndex then
  return {"NOOP", "QUESTION_MISMATCH"}
end

-- Independently recalculate eligiblePlayers and answeredEligible inside Lua
local playerPairs = redis.call("HGETALL", playersKey)
local eligiblePlayers = 0
local answeredEligible = 0

for i = 1, #playerPairs, 2 do
  local pid = playerPairs[i]
  local pjson = playerPairs[i + 1]
  local pok, p = pcall(cjson.decode, pjson)
  if pok and type(p) == "table" and p.left ~= true then
    eligiblePlayers = eligiblePlayers + 1
    if redis.call("HEXISTS", answersKey, pid) == 1 then
      answeredEligible = answeredEligible + 1
    end
  end
end

local questionEndsAt = tonumber(redis.call("HGET", roomKey, "questionEndsAt") or "0")
local deadlineReached = nowMs >= questionEndsAt
local allEligibleAnswered = (eligiblePlayers == 0) or (answeredEligible >= eligiblePlayers)

if not deadlineReached and not allEligibleAnswered then
  return {"NOOP", "NOT_READY"}
end

local rawQuestions = redis.call("GET", questionsKey)
if not rawQuestions then
  return {"ERR", "INTERNAL_ERROR"}
end

local questions = cjson.decode(rawQuestions)
local question = questions[currentQuestion + 1]
if not question then
  return {"ERR", "INVALID_QUESTION"}
end

local correctOptionIndex = tonumber(question.correctOptionIndex)
local correctAnswer = question.options[correctOptionIndex + 1]

local answerStats = {
  correct = 0,
  incorrect = 0,
  unanswered = 0
}
local privateResults = {}

for i = 1, #playerPairs, 2 do
  local pid = playerPairs[i]
  local pjson = playerPairs[i + 1]
  local pok, p = pcall(cjson.decode, pjson)
  local activeSocketId = cjson.null
  local connected = false
  local isLeft = false
  if pok and type(p) == "table" then
    if type(p.activeSocketId) == "string" then
      activeSocketId = p.activeSocketId
    end
    connected = p.connected == true
    isLeft = p.left == true
  end

  local rawStat = redis.call("HGET", statsKey, pid)
  local stat = { correct = 0, wrong = 0, unanswered = 0 }
  if rawStat then
    local sok, decodedStat = pcall(cjson.decode, rawStat)
    if sok and type(decodedStat) == "table" then
      stat.correct = tonumber(decodedStat.correct) or 0
      stat.wrong = tonumber(decodedStat.wrong) or 0
      stat.unanswered = tonumber(decodedStat.unanswered) or 0
    end
  end

  local rawSelected = redis.call("HGET", answersKey, pid)
  local selectedOptionIndex = cjson.null
  local isCorrect = false
  local pointsEarned = 0

  if rawSelected then
    local selected = tonumber(rawSelected)
    selectedOptionIndex = selected
    if selected == correctOptionIndex then
      isCorrect = true
      pointsEarned = pointsCorrect
      stat.correct = stat.correct + 1
      answerStats.correct = answerStats.correct + 1
      redis.call("ZINCRBY", scoresKey, pointsCorrect, pid)
    else
      stat.wrong = stat.wrong + 1
      answerStats.incorrect = answerStats.incorrect + 1
    end
  else
    stat.unanswered = stat.unanswered + 1
    answerStats.unanswered = answerStats.unanswered + 1
  end

  redis.call("HSET", statsKey, pid, cjson.encode(stat))
  local totalScore = tonumber(redis.call("ZSCORE", scoresKey, pid) or "0")

  privateResults[#privateResults + 1] = {
    playerId = pid,
    selectedOptionIndex = selectedOptionIndex,
    isCorrect = isCorrect,
    pointsEarned = pointsEarned,
    totalScore = totalScore,
    activeSocketId = activeSocketId,
    connected = connected,
    left = isLeft
  }
end

redis.call("HSET", roomKey,
  "status", "QUESTION_REVEAL",
  "questionClosedAt", tostring(nowMs),
  "updatedAt", nowIso
)
redis.call("SREM", activeRoomsKey, roomCode)

redis.call("EXPIRE", roomKey, roomTtl)
redis.call("EXPIRE", playersKey, roomTtl)
redis.call("EXPIRE", roomCodeKey, roomTtl)
redis.call("EXPIRE", scoresKey, roomTtl)
redis.call("EXPIRE", statsKey, roomTtl)
if redis.call("EXISTS", questionsKey) == 1 then
  redis.call("EXPIRE", questionsKey, roomTtl)
end
if redis.call("EXISTS", answersKey) == 1 then
  redis.call("EXPIRE", answersKey, roomTtl)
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

return {
  "OK",
  tostring(currentQuestion),
  tostring(correctOptionIndex),
  correctAnswer,
  cjson.encode(answerStats),
  cjson.encode(privateResults)
}
`;

const NEXT_QUESTION_SCRIPT = `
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
local activeRoomsKey = KEYS[11]
local unpersistedKey = KEYS[12]

local roomCode = ARGV[1]
local hostId = ARGV[2]
local expectedQuestionIndex = tonumber(ARGV[3])
local nowMs = tonumber(ARGV[4])
local nowIso = ARGV[5]
local roomTtl = tonumber(ARGV[6])
local redisPrefix = ARGV[7]
local fallbackGameId = ARGV[8]

local status = redis.call("HGET", roomKey, "status")
if not status or status == "CLOSED" then
  return {"ERR", "ROOM_NOT_FOUND"}
end

local ownerId = redis.call("HGET", roomKey, "hostId")
if ownerId ~= hostId then
  return {"ERR", "FORBIDDEN"}
end

if status == "COMPLETED" then
  return {"ERR", "GAME_COMPLETED"}
end

if status ~= "QUESTION_REVEAL" then
  return {"ERR", "INVALID_GAME_STATE"}
end

local currentQuestion = tonumber(redis.call("HGET", roomKey, "currentQuestion") or "-1")
if currentQuestion ~= expectedQuestionIndex then
  return {"ERR", "INVALID_QUESTION"}
end

local totalQuestions = tonumber(redis.call("HGET", roomKey, "totalQuestions") or "0")
local nextIndex = currentQuestion + 1

if nextIndex < totalQuestions then
  local rawQuestions = redis.call("GET", questionsKey)
  if not rawQuestions then
    return {"ERR", "INTERNAL_ERROR"}
  end
  local questions = cjson.decode(rawQuestions)
  local nextQuestion = questions[nextIndex + 1]
  if not nextQuestion then
    return {"ERR", "INTERNAL_ERROR"}
  end

  local timeLimitMs = tonumber(nextQuestion.timeLimit) * 1000
  local endsAtMs = nowMs + timeLimitMs

  -- Clear only current-question answers when advancing
  redis.call("DEL", answersKey)
  redis.call("HSET", roomKey,
    "status", "QUESTION_ACTIVE",
    "currentQuestion", tostring(nextIndex),
    "questionStartedAt", tostring(nowMs),
    "questionEndsAt", tostring(endsAtMs),
    "updatedAt", nowIso
  )
  redis.call("HDEL", roomKey, "questionClosedAt")
  redis.call("SADD", activeRoomsKey, roomCode)

  redis.call("EXPIRE", roomKey, roomTtl)
  redis.call("EXPIRE", playersKey, roomTtl)
  redis.call("EXPIRE", roomCodeKey, roomTtl)
  redis.call("EXPIRE", questionsKey, roomTtl)
  redis.call("EXPIRE", scoresKey, roomTtl)
  redis.call("EXPIRE", statsKey, roomTtl)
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

  return {"ADVANCED", tostring(nextIndex), tostring(nowMs), tostring(endsAtMs)}
end

-- No questions remain: atomically transition to COMPLETED, write immutable result snapshot,
-- and register gameId in quizpulse:games:unpersisted in the same script (zero crash window).
local gameId = redis.call("HGET", roomKey, "gameId")
if not gameId or gameId == "" then
  gameId = fallbackGameId
  redis.call("HSET", roomKey, "gameId", gameId)
end

local quizId = redis.call("HGET", roomKey, "quizId") or ""
local quizTitle = redis.call("HGET", roomKey, "quizTitle") or ""
local startedAt = redis.call("HGET", roomKey, "startedAt") or tostring(nowMs)
if startedAt == "" or startedAt == "0" then
  startedAt = tostring(nowMs)
end

local playerPairs = redis.call("HGETALL", playersKey)
local leaderboard = {}
local playerIds = {}

for i = 1, #playerPairs, 2 do
  local pid = playerPairs[i]
  local rawPlayer = playerPairs[i + 1]
  local nickname = pid
  local pok, p = pcall(cjson.decode, rawPlayer)
  if pok and type(p) == "table" and type(p.nickname) == "string" then
    nickname = p.nickname
  end

  local score = tonumber(redis.call("ZSCORE", scoresKey, pid) or "0") or 0
  local stat = { correct = 0, wrong = 0, unanswered = 0 }
  local rawStat = redis.call("HGET", statsKey, pid)
  if rawStat then
    local sok, decodedStat = pcall(cjson.decode, rawStat)
    if sok and type(decodedStat) == "table" then
      stat.correct = tonumber(decodedStat.correct) or 0
      stat.wrong = tonumber(decodedStat.wrong) or 0
      stat.unanswered = tonumber(decodedStat.unanswered) or 0
    end
  end

  playerIds[#playerIds + 1] = pid
  leaderboard[#leaderboard + 1] = {
    playerId = pid,
    nickname = nickname,
    score = score,
    correctAnswers = stat.correct,
    wrongAnswers = stat.wrong,
    unanswered = stat.unanswered,
    rank = 1
  }
end

table.sort(leaderboard, function(a, b)
  if a.score ~= b.score then
    return a.score > b.score
  end
  local aName = string.lower(a.nickname or "")
  local bName = string.lower(b.nickname or "")
  if aName ~= bName then
    return aName < bName
  end
  return a.playerId < b.playerId
end)

local currentRank = 1
for idx, entry in ipairs(leaderboard) do
  if idx > 1 and entry.score == leaderboard[idx - 1].score then
    entry.rank = currentRank
  else
    currentRank = idx
    entry.rank = currentRank
  end
end

local playersJson = #leaderboard > 0 and cjson.encode(leaderboard) or "[]"
local playerIdsJson = #playerIds > 0 and cjson.encode(playerIds) or "[]"
local resultKey = redisPrefix .. "game:" .. gameId .. ":result"

redis.call("HSET", roomKey,
  "status", "COMPLETED",
  "completedAt", tostring(nowMs),
  "persisted", "0",
  "resultId", "",
  "updatedAt", nowIso
)
redis.call("HSET", resultKey,
  "gameId", gameId,
  "roomCode", roomCode,
  "hostId", ownerId,
  "quizId", quizId,
  "quizTitle", quizTitle,
  "startedAt", startedAt,
  "completedAt", tostring(nowMs),
  "totalQuestions", tostring(totalQuestions),
  "totalPlayers", tostring(#leaderboard),
  "playersJson", playersJson,
  "playerIdsJson", playerIdsJson,
  "persisted", "0",
  "resultId", "",
  "attempts", "0",
  "lastError", ""
)
redis.call("EXPIRE", resultKey, roomTtl)
redis.call("ZADD", unpersistedKey, nowMs, gameId)
redis.call("SREM", activeRoomsKey, roomCode)
redis.call("SREM", quizRoomsKey, roomCode)

redis.call("EXPIRE", roomKey, roomTtl)
redis.call("EXPIRE", playersKey, roomTtl)
redis.call("EXPIRE", roomCodeKey, roomTtl)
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
if redis.call("EXISTS", nicknamesKey) == 1 then
  redis.call("EXPIRE", nicknamesKey, roomTtl)
end
if redis.call("EXISTS", sessionsKey) == 1 then
  redis.call("EXPIRE", sessionsKey, roomTtl)
end

return {"COMPLETED", tostring(nowMs), gameId}
`;

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function getGameKeys(roomCode, quizId) {
  return [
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
  ];
}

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

function parseScoresHash(rawArray) {
  const map = new Map();
  if (!Array.isArray(rawArray)) {
    return map;
  }
  for (let i = 0; i < rawArray.length; i += 2) {
    map.set(rawArray[i], Number(rawArray[i + 1]) || 0);
  }
  return map;
}

function parseStatsHash(rawMap) {
  const map = new Map();
  if (!rawMap || typeof rawMap !== "object") {
    return map;
  }
  for (const [playerId, raw] of Object.entries(rawMap)) {
    const parsed = parseJsonSafe(raw, { correct: 0, wrong: 0, unanswered: 0 });
    map.set(playerId, {
      correctAnswers: Number(parsed.correct) || 0,
      wrongAnswers: Number(parsed.wrong) || 0,
      unanswered: Number(parsed.unanswered) || 0,
    });
  }
  return map;
}

function toSafeQuestionPayload({ question, questionIndex, totalQuestions, startedAt, endsAt, serverNow }) {
  return {
    questionIndex,
    totalQuestions,
    questionText: question.questionText,
    options: [...question.options],
    timeLimit: question.timeLimit,
    startedAt,
    endsAt,
    serverNow,
  };
}

function countEligibleProgress(records, answersMap) {
  let eligiblePlayers = 0;
  let answeredCount = 0;
  for (const record of records) {
    if (!record.left) {
      eligiblePlayers += 1;
      if (Object.prototype.hasOwnProperty.call(answersMap, record.playerId)) {
        answeredCount += 1;
      }
    }
  }
  return {
    eligiblePlayers,
    answeredCount,
    totalPlayers: records.length,
  };
}

export function buildCompetitionLeaderboard(records, scoresMap, statsMap, { includeStats = false } = {}) {
  const entries = records.map((record) => {
    const score = scoresMap.get(record.playerId) ?? 0;
    const base = {
      ...formatPublicPlayer(record),
      score,
    };
    if (includeStats) {
      const stat = statsMap.get(record.playerId) || {
        correctAnswers: 0,
        wrongAnswers: 0,
        unanswered: 0,
      };
      base.correctAnswers = stat.correctAnswers;
      base.wrongAnswers = stat.wrongAnswers;
      base.unanswered = stat.unanswered;
    }
    return base;
  });

  entries.sort((a, b) => {
    if (b.score !== a.score) {
      return b.score - a.score;
    }
    const nameCmp = a.nickname.localeCompare(b.nickname, undefined, { sensitivity: "base" });
    if (nameCmp !== 0) {
      return nameCmp;
    }
    return a.playerId.localeCompare(b.playerId);
  });

  let currentRank = 1;
  return entries.map((entry, idx) => {
    if (idx > 0 && entry.score === entries[idx - 1].score) {
      return { ...entry, rank: currentRank };
    }
    currentRank = idx + 1;
    return { ...entry, rank: currentRank };
  });
}

function buildRevealFromState(questionIndex, question, records, answersMap) {
  const answerStats = { correct: 0, incorrect: 0, unanswered: 0 };
  for (const record of records) {
    if (Object.prototype.hasOwnProperty.call(answersMap, record.playerId)) {
      const selected = Number.parseInt(answersMap[record.playerId], 10);
      if (selected === question.correctOptionIndex) {
        answerStats.correct += 1;
      } else {
        answerStats.incorrect += 1;
      }
    } else {
      answerStats.unanswered += 1;
    }
  }
  return {
    questionIndex,
    correctOptionIndex: question.correctOptionIndex,
    correctAnswer: question.options[question.correctOptionIndex],
    answerStats,
  };
}

function buildPrivateAnswer(status, currentQuestion, question, playerId, answersMap, scoresMap) {
  const hasAnswer = Object.prototype.hasOwnProperty.call(answersMap, playerId);
  const selectedOptionIndex = hasAnswer ? Number.parseInt(answersMap[playerId], 10) : null;

  if (status === ROOM_STATUS.QUESTION_ACTIVE) {
    return hasAnswer ? { questionIndex: currentQuestion, selectedOptionIndex } : null;
  }

  if (status === ROOM_STATUS.QUESTION_REVEAL) {
    const isCorrect = hasAnswer && selectedOptionIndex === question.correctOptionIndex;
    const pointsEarned = hasAnswer
      ? isCorrect
        ? POINTS_CORRECT
        : POINTS_INCORRECT
      : POINTS_UNANSWERED;
    return {
      questionIndex: currentQuestion,
      selectedOptionIndex,
      isCorrect,
      pointsEarned,
      totalScore: scoresMap.get(playerId) ?? 0,
    };
  }

  return null;
}

function mapLuaError(code, fallbackMessage = "Game operation failed") {
  switch (code) {
    case "ROOM_NOT_FOUND":
      return new AppError("Room not found", 404, "ROOM_NOT_FOUND");
    case "FORBIDDEN":
      return new AppError("You do not own this room", 403, "FORBIDDEN");
    case "GAME_ALREADY_STARTED":
      return new AppError("Game has already started", 409, "GAME_ALREADY_STARTED");
    case "GAME_NOT_STARTED":
      return new AppError("Game has not started yet", 409, "GAME_NOT_STARTED");
    case "GAME_COMPLETED":
      return new AppError("Game has already completed", 409, "GAME_COMPLETED");
    case "INVALID_GAME_STATE":
      return new AppError("Operation is not allowed in the current game state", 409, "INVALID_GAME_STATE");
    case "INVALID_QUESTION":
      return new AppError("Invalid question index", 409, "INVALID_QUESTION");
    case "INVALID_ANSWER":
      return new AppError("Invalid answer option", 400, "INVALID_ANSWER");
    case "INVALID_SESSION":
      return new AppError("Player session is invalid or expired", 401, "INVALID_SESSION");
    case "ALREADY_ANSWERED":
      return new AppError("You have already answered this question", 409, "ALREADY_ANSWERED");
    case "ANSWER_EXPIRED":
      return new AppError("The answer deadline has passed", 409, "ANSWER_EXPIRED");
    default:
      return new AppError(fallbackMessage, 500, "INTERNAL_ERROR");
  }
}

// ---------------------------------------------------------------------------
// Timer Manager & Startup Recovery
// ---------------------------------------------------------------------------

export function clearRoomTimers(roomCode) {
  const existing = roomTimers.get(roomCode);
  if (!existing) {
    return;
  }
  if (existing.closeTimeout) {
    clearTimeout(existing.closeTimeout);
  }
  if (existing.heartbeatInterval) {
    clearInterval(existing.heartbeatInterval);
  }
  roomTimers.delete(roomCode);
}

export function disposeAllGameTimers() {
  for (const roomCode of roomTimers.keys()) {
    clearRoomTimers(roomCode);
  }
}

export function scheduleQuestionTimers(io, roomCode, questionIndex, endsAt) {
  clearRoomTimers(roomCode);

  const delayMs = Math.max(0, endsAt - Date.now());
  const closeTimeout = setTimeout(() => {
    tryCloseQuestion(io, roomCode, questionIndex).catch((err) => {
      console.error(`[GameService] Failed to auto-close question for ${roomCode}:`, err?.message || err);
    });
  }, delayMs);

  const heartbeatInterval = setInterval(() => {
    const serverNow = Date.now();
    const remainingMs = Math.max(0, endsAt - serverNow);
    const remainingSeconds = Math.ceil(remainingMs / 1000);
    io.to(getSocketRoomName(roomCode)).emit("game:timer", {
      questionIndex,
      endsAt,
      serverNow,
      remainingSeconds,
    });
    if (remainingMs <= 0) {
      clearInterval(heartbeatInterval);
    }
  }, TIMER_HEARTBEAT_MS);

  roomTimers.set(roomCode, {
    closeTimeout,
    heartbeatInterval,
    endsAt,
    questionIndex,
  });
}

export async function recoverActiveRoomTimers(io) {
  if (!io) {
    return;
  }

  let redis;
  try {
    redis = requireRedisClient();
  } catch {
    return;
  }

  const activeCodes = await redis.smembers(redisKeys.activeRooms());
  if (!activeCodes || activeCodes.length === 0) {
    return;
  }

  const nowMs = Date.now();
  for (const roomCode of activeCodes) {
    try {
      const [status, rawQuestionIndex, rawEndsAt] = await redis.hmget(
        redisKeys.room(roomCode),
        "status",
        "currentQuestion",
        "questionEndsAt"
      );

      if (status !== ROOM_STATUS.QUESTION_ACTIVE) {
        await redis.srem(redisKeys.activeRooms(), roomCode);
        clearRoomTimers(roomCode);
        continue;
      }

      const questionIndex = Number.parseInt(rawQuestionIndex ?? "-1", 10);
      const endsAt = Number.parseInt(rawEndsAt ?? "0", 10);

      if (questionIndex < 0 || !Number.isFinite(endsAt)) {
        await redis.srem(redisKeys.activeRooms(), roomCode);
        clearRoomTimers(roomCode);
        continue;
      }

      if (nowMs >= endsAt) {
        await tryCloseQuestion(io, roomCode, questionIndex);
      } else {
        scheduleQuestionTimers(io, roomCode, questionIndex, endsAt);
      }
    } catch (err) {
      console.error(`[GameService] Failed to recover timer for room ${roomCode}:`, err?.message || err);
    }
  }
}

// ---------------------------------------------------------------------------
// Core Game Operations
// ---------------------------------------------------------------------------

async function loadRoomContext(roomCode) {
  const redis = requireRedisClient();
  const [roomData, rawPlayers, rawQuestions, rawAnswers, rawScores, rawStats] = await Promise.all([
    redis.hgetall(redisKeys.room(roomCode)),
    redis.hgetall(redisKeys.players(roomCode)),
    redis.get(redisKeys.questions(roomCode)),
    redis.hgetall(redisKeys.answers(roomCode)),
    redis.zrevrange(redisKeys.scores(roomCode), 0, -1, "WITHSCORES"),
    redis.hgetall(redisKeys.stats(roomCode)),
  ]);

  if (!roomData || !roomData.status || roomData.status === ROOM_STATUS.CLOSED) {
    throw new AppError("Room not found", 404, "ROOM_NOT_FOUND");
  }

  return {
    roomData,
    records: parsePlayerRecords(rawPlayers),
    questions: parseJsonSafe(rawQuestions, []),
    answersMap: rawAnswers || {},
    scoresMap: parseScoresHash(rawScores),
    statsMap: parseStatsHash(rawStats),
  };
}

/**
 * Attempts to atomically close the current question via CLOSE_QUESTION_SCRIPT.
 * Lua independently verifies status, questionIndex, deadline, and eligible-player counts.
 * Returns `{ closed: true, ... }` when this call performed the transition, or `{ closed: false }`.
 */
export async function tryCloseQuestion(io, roomCode, expectedQuestionIndex) {
  const redis = requireRedisClient();
  const quizId = await redis.hget(redisKeys.room(roomCode), "quizId");
  if (!quizId) {
    clearRoomTimers(roomCode);
    return { closed: false };
  }

  const nowMs = Date.now();
  const nowIso = new Date(nowMs).toISOString();

  const result = await redis.eval(
    CLOSE_QUESTION_SCRIPT,
    11,
    ...getGameKeys(roomCode, quizId),
    redisKeys.activeRooms(),
    roomCode,
    String(expectedQuestionIndex),
    String(nowMs),
    nowIso,
    String(env.roomTtlSeconds),
    String(POINTS_CORRECT)
  );

  if (!Array.isArray(result) || result[0] !== "OK") {
    if (result?.[0] === "NOOP" && result?.[1] !== "NOT_READY") {
      clearRoomTimers(roomCode);
    }
    if (result?.[0] === "ERR") {
      throw mapLuaError(result[1], "Failed to close question");
    }
    return { closed: false };
  }

  clearRoomTimers(roomCode);

  const questionIndex = Number.parseInt(result[1], 10);
  const correctOptionIndex = Number.parseInt(result[2], 10);
  const correctAnswer = result[3];
  const answerStats = parseJsonSafe(result[4], { correct: 0, incorrect: 0, unanswered: 0 });
  const privateResults = parseJsonSafe(result[5], []);

  const context = await loadRoomContext(roomCode);
  const leaderboard = buildCompetitionLeaderboard(
    context.records,
    context.scoresMap,
    context.statsMap
  );

  const revealPayload = {
    questionIndex,
    correctOptionIndex,
    correctAnswer,
    answerStats,
  };

  const leaderboardPayload = {
    questionIndex,
    totalPlayers: context.records.length,
    players: leaderboard,
  };

  if (io) {
    const socketRoom = getSocketRoomName(roomCode);
    io.to(socketRoom).emit("game:answer-reveal", revealPayload);
    io.to(socketRoom).emit("game:leaderboard", leaderboardPayload);

    // Emit private per-player answer feedback strictly to each player's own socket
    for (const entry of privateResults) {
      if (entry.left || !entry.connected || typeof entry.activeSocketId !== "string") {
        continue;
      }
      const targetSocket = io.sockets.sockets.get(entry.activeSocketId);
      if (
        targetSocket &&
        targetSocket.data?.player?.playerId === entry.playerId &&
        targetSocket.data?.player?.roomCode === roomCode
      ) {
        targetSocket.emit("game:answer-result", {
          questionIndex,
          selectedOptionIndex: entry.selectedOptionIndex,
          isCorrect: Boolean(entry.isCorrect),
          pointsEarned: Number(entry.pointsEarned) || 0,
          totalScore: Number(entry.totalScore) || 0,
        });
      }
    }
  }

  return {
    closed: true,
    reveal: revealPayload,
    leaderboard: leaderboardPayload,
  };
}

/**
 * Checks whether an active question's deadline has passed and closes it lazily if needed.
 */
export async function ensureDeadlineEnforced(io, roomCode) {
  const redis = requireRedisClient();
  const [status, rawQuestionIndex, rawEndsAt] = await redis.hmget(
    redisKeys.room(roomCode),
    "status",
    "currentQuestion",
    "questionEndsAt"
  );

  if (status !== ROOM_STATUS.QUESTION_ACTIVE) {
    return false;
  }

  const questionIndex = Number.parseInt(rawQuestionIndex ?? "-1", 10);
  const endsAt = Number.parseInt(rawEndsAt ?? "0", 10);
  if (questionIndex >= 0 && Number.isFinite(endsAt) && Date.now() >= endsAt) {
    const outcome = await tryCloseQuestion(io, roomCode, questionIndex);
    return outcome.closed;
  }
  return false;
}

export async function startGame(io, hostId, roomCode) {
  const redis = requireRedisClient();
  const [quizId, ownerId, status] = await redis.hmget(
    redisKeys.room(roomCode),
    "quizId",
    "hostId",
    "status"
  );

  if (!status || !quizId || status === ROOM_STATUS.CLOSED) {
    throw new AppError("Room not found", 404, "ROOM_NOT_FOUND");
  }
  if (ownerId !== String(hostId)) {
    throw new AppError("You do not own this room", 403, "FORBIDDEN");
  }
  if (status === ROOM_STATUS.COMPLETED) {
    throw new AppError("Game has already completed", 409, "GAME_COMPLETED");
  }
  if (status !== ROOM_STATUS.WAITING) {
    throw new AppError("Game has already started", 409, "GAME_ALREADY_STARTED");
  }

  const quiz = await Quiz.findOne({ _id: quizId, createdBy: hostId })
    .select("title questions")
    .lean();

  if (!quiz) {
    throw new AppError("Quiz not found", 404, "QUIZ_NOT_FOUND");
  }

  const rawQuestions = Array.isArray(quiz.questions) ? quiz.questions : [];
  if (rawQuestions.length < 1) {
    throw new AppError("Quiz must contain at least one question to start", 400, "QUIZ_EMPTY");
  }

  // Immutable quiz snapshot for active gameplay
  const snapshot = rawQuestions.map((q) => ({
    questionText: q.questionText,
    options: [...q.options],
    correctOptionIndex: q.correctOptionIndex,
    timeLimit: q.timeLimit,
  }));

  const nowMs = Date.now();
  const nowIso = new Date(nowMs).toISOString();
  const firstTimeLimitMs = snapshot[0].timeLimit * 1000;
  const gameId = crypto.randomUUID();
  const quizTitleSnapshot = quiz.title || "";

  const result = await redis.eval(
    START_GAME_SCRIPT,
    11,
    ...getGameKeys(roomCode, quizId),
    redisKeys.activeRooms(),
    roomCode,
    String(hostId),
    JSON.stringify(snapshot),
    String(snapshot.length),
    String(firstTimeLimitMs),
    String(nowMs),
    nowIso,
    String(env.roomTtlSeconds),
    gameId,
    quizTitleSnapshot
  );

  if (!Array.isArray(result) || result[0] !== "OK") {
    throw mapLuaError(result?.[1], "Failed to start game");
  }

  const startedAt = Number.parseInt(result[1], 10);
  const endsAt = Number.parseInt(result[2], 10);
  const eligiblePlayers = Number.parseInt(result[3], 10);
  const totalPlayers = Number.parseInt(result[4], 10);

  const gameStartedPayload = {
    gameId,
    roomCode,
    quizTitle: quizTitleSnapshot,
    status: ROOM_STATUS.QUESTION_ACTIVE,
    totalQuestions: snapshot.length,
    currentQuestion: 0,
    startedAt,
    totalPlayers,
    eligiblePlayers,
  };

  const questionPayload = toSafeQuestionPayload({
    question: snapshot[0],
    questionIndex: 0,
    totalQuestions: snapshot.length,
    startedAt,
    endsAt,
    serverNow: startedAt,
  });

  if (io) {
    const socketRoom = getSocketRoomName(roomCode);
    io.to(socketRoom).emit("game:started", gameStartedPayload);
    io.to(socketRoom).emit("game:question", questionPayload);
    scheduleQuestionTimers(io, roomCode, 0, endsAt);
  }

  return {
    ...gameStartedPayload,
    question: questionPayload,
  };
}

export async function submitAnswer(io, { roomCode, playerId, questionIndex, selectedOptionIndex }) {
  const redis = requireRedisClient();
  const quizId = await redis.hget(redisKeys.room(roomCode), "quizId");
  if (!quizId) {
    throw new AppError("Room not found", 404, "ROOM_NOT_FOUND");
  }

  const nowMs = Date.now();
  const nowIso = new Date(nowMs).toISOString();

  const result = await redis.eval(
    SUBMIT_ANSWER_SCRIPT,
    10,
    ...getGameKeys(roomCode, quizId),
    playerId,
    String(questionIndex),
    String(selectedOptionIndex),
    String(OPTION_COUNT),
    String(nowMs),
    nowIso,
    String(env.roomTtlSeconds)
  );

  if (!Array.isArray(result) || result[0] !== "OK") {
    const code = result?.[1];
    // Late answer triggers/respects atomic question closure
    if (code === "ANSWER_EXPIRED") {
      const targetQuestion = Number.parseInt(result?.[2] ?? String(questionIndex), 10);
      if (Number.isInteger(targetQuestion) && targetQuestion >= 0) {
        await tryCloseQuestion(io, roomCode, targetQuestion);
      }
    }
    throw mapLuaError(code, "Unable to submit answer");
  }

  const answeredCount = Number.parseInt(result[1], 10);
  const eligiblePlayers = Number.parseInt(result[2], 10);

  if (io) {
    io.to(getSocketRoomName(roomCode)).emit("game:answer-submitted", {
      playerId,
      questionIndex,
      answeredCount,
      eligiblePlayers,
    });
  }

  // Always let CLOSE_QUESTION_SCRIPT independently verify early closure inside Lua
  await tryCloseQuestion(io, roomCode, questionIndex);

  return {
    roomCode,
    questionIndex,
    selectedOptionIndex,
    answeredCount,
    eligiblePlayers,
  };
}

export async function advanceOrCompleteGame(io, hostId, roomCode, expectedQuestionIndex) {
  // Enforce deadline lazily in case a question is overdue
  await ensureDeadlineEnforced(io, roomCode);

  const redis = requireRedisClient();
  const quizId = await redis.hget(redisKeys.room(roomCode), "quizId");
  if (!quizId) {
    throw new AppError("Room not found", 404, "ROOM_NOT_FOUND");
  }

  const nowMs = Date.now();
  const nowIso = new Date(nowMs).toISOString();

  const result = await redis.eval(
    NEXT_QUESTION_SCRIPT,
    12,
    ...getGameKeys(roomCode, quizId),
    redisKeys.activeRooms(),
    redisKeys.unpersistedGames(),
    roomCode,
    String(hostId),
    String(expectedQuestionIndex),
    String(nowMs),
    nowIso,
    String(env.roomTtlSeconds),
    REDIS_PREFIX,
    crypto.randomUUID()
  );

  if (!Array.isArray(result) || (result[0] !== "ADVANCED" && result[0] !== "COMPLETED")) {
    throw mapLuaError(result?.[1], "Unable to advance game");
  }

  clearRoomTimers(roomCode);

  const context = await loadRoomContext(roomCode);

  if (result[0] === "ADVANCED") {
    const nextIndex = Number.parseInt(result[1], 10);
    const startedAt = Number.parseInt(result[2], 10);
    const endsAt = Number.parseInt(result[3], 10);
    const nextQuestion = context.questions[nextIndex];
    const progress = countEligibleProgress(context.records, context.answersMap);

    const questionPayload = toSafeQuestionPayload({
      question: nextQuestion,
      questionIndex: nextIndex,
      totalQuestions: context.questions.length,
      startedAt,
      endsAt,
      serverNow: startedAt,
    });

    if (io) {
      io.to(getSocketRoomName(roomCode)).emit("game:question", questionPayload);
      scheduleQuestionTimers(io, roomCode, nextIndex, endsAt);
    }

    return {
      action: "ADVANCED",
      status: ROOM_STATUS.QUESTION_ACTIVE,
      currentQuestion: nextIndex,
      answeredCount: progress.answeredCount,
      eligiblePlayers: progress.eligiblePlayers,
      totalPlayers: progress.totalPlayers,
      question: questionPayload,
    };
  }

  // COMPLETED (immutable snapshot & unpersisted entry were already written atomically in Lua)
  const completedAt = Number.parseInt(result[1], 10);
  const startedAt = Number.parseInt(context.roomData.startedAt || "0", 10) || completedAt;
  const gameId = result[2] || context.roomData.gameId;
  const quizTitle = context.roomData.quizTitle || "";
  const leaderboard = buildCompetitionLeaderboard(
    context.records,
    context.scoresMap,
    context.statsMap,
    { includeStats: true }
  );

  const completedPayload = {
    gameId,
    roomCode,
    quizTitle,
    totalQuestions: context.questions.length,
    totalPlayers: context.records.length,
    startedAt,
    completedAt,
    persisted: false,
    resultId: null,
    leaderboard,
  };

  // Immediately emit completion without waiting for MongoDB availability
  if (io) {
    io.to(getSocketRoomName(roomCode)).emit("game:completed", completedPayload);
  }

  // Trigger bounded async MongoDB persistence; background recovery handles any failure/retry
  persistGameResult(io, gameId).catch((err) => {
    console.error(`[GameService] Async persistence failed for game ${gameId}:`, err?.message || err);
  });

  return {
    action: "COMPLETED",
    status: ROOM_STATUS.COMPLETED,
    results: completedPayload,
  };
}

/**
 * Builds the authoritative gameplay snapshot attached to `room:rejoin` (host)
 * and `game:reconnect` (player). Strictly separates public state from player-private `myAnswer`.
 */
export async function getGameStateSnapshot(roomCode, { playerId = null } = {}) {
  const context = await loadRoomContext(roomCode);
  const { roomData, records, questions, answersMap, scoresMap, statsMap } = context;
  const status = roomData.status;

  if (status === ROOM_STATUS.WAITING) {
    return null;
  }

  const serverNow = Date.now();
  const currentQuestion = Number.parseInt(roomData.currentQuestion ?? "-1", 10);
  const totalQuestions = questions.length || Number.parseInt(roomData.totalQuestions || "0", 10) || 0;
  const progress = countEligibleProgress(records, answersMap);
  const startedAt = Number.parseInt(roomData.startedAt || "0", 10) || null;

  const base = {
    status,
    currentQuestion,
    totalQuestions,
    startedAt,
    serverNow,
    answeredCount: progress.answeredCount,
    eligiblePlayers: progress.eligiblePlayers,
    totalPlayers: progress.totalPlayers,
  };

  if (status === ROOM_STATUS.QUESTION_ACTIVE) {
    const question = questions[currentQuestion];
    const qStartedAt = Number.parseInt(roomData.questionStartedAt || "0", 10);
    const qEndsAt = Number.parseInt(roomData.questionEndsAt || "0", 10);
    return {
      ...base,
      question: question
        ? toSafeQuestionPayload({
            question,
            questionIndex: currentQuestion,
            totalQuestions,
            startedAt: qStartedAt,
            endsAt: qEndsAt,
            serverNow,
          })
        : null,
      myAnswer: playerId
        ? buildPrivateAnswer(status, currentQuestion, question, playerId, answersMap, scoresMap)
        : null,
      score: playerId ? scoresMap.get(playerId) ?? 0 : undefined,
    };
  }

  if (status === ROOM_STATUS.QUESTION_REVEAL) {
    const question = questions[currentQuestion];
    const leaderboard = buildCompetitionLeaderboard(records, scoresMap, statsMap);
    return {
      ...base,
      question: question
        ? toSafeQuestionPayload({
            question,
            questionIndex: currentQuestion,
            totalQuestions,
            startedAt: Number.parseInt(roomData.questionStartedAt || "0", 10),
            endsAt: Number.parseInt(roomData.questionEndsAt || "0", 10),
            serverNow,
          })
        : null,
      reveal: question ? buildRevealFromState(currentQuestion, question, records, answersMap) : null,
      leaderboard: {
        questionIndex: currentQuestion,
        totalPlayers: records.length,
        players: leaderboard,
      },
      myAnswer: playerId
        ? buildPrivateAnswer(status, currentQuestion, question, playerId, answersMap, scoresMap)
        : null,
      score: playerId ? scoresMap.get(playerId) ?? 0 : undefined,
    };
  }

  if (status === ROOM_STATUS.COMPLETED) {
    const completedAt = Number.parseInt(roomData.completedAt || "0", 10) || null;
    const gameId = roomData.gameId || null;
    let persisted = roomData.persisted === "1";
    let resultId = roomData.resultId || null;

    if (gameId) {
      try {
        const redis = requireRedisClient();
        const [snapPersisted, snapResultId] = await redis.hmget(
          redisKeys.gameResult(gameId),
          "persisted",
          "resultId"
        );
        if (snapPersisted === "1") {
          persisted = true;
          resultId = snapResultId || resultId;
        }
      } catch {
        // Fall back to room hash metadata
      }
    }

    const leaderboard = buildCompetitionLeaderboard(records, scoresMap, statsMap, {
      includeStats: true,
    });
    return {
      ...base,
      gameId,
      completedAt,
      results: {
        gameId,
        roomCode,
        quizTitle: roomData.quizTitle || "",
        totalQuestions,
        totalPlayers: records.length,
        startedAt,
        completedAt,
        persisted,
        resultId,
        leaderboard,
      },
      score: playerId ? scoresMap.get(playerId) ?? 0 : undefined,
    };
  }

  return null;
}

/**
 * Returns live eligible-player answer progress after a mid-game leave.
 */
export async function getEligibleProgress(roomCode) {
  const redis = requireRedisClient();
  const [rawPlayers, rawAnswers, rawQuestionIndex] = await Promise.all([
    redis.hgetall(redisKeys.players(roomCode)),
    redis.hgetall(redisKeys.answers(roomCode)),
    redis.hget(redisKeys.room(roomCode), "currentQuestion"),
  ]);
  const records = parsePlayerRecords(rawPlayers);
  const progress = countEligibleProgress(records, rawAnswers || {});
  return {
    questionIndex: Number.parseInt(rawQuestionIndex ?? "-1", 10),
    ...progress,
  };
}

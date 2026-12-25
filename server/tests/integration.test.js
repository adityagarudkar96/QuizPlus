import assert from "node:assert/strict";
import http from "node:http";
import { after, before, describe, it } from "node:test";
import dotenv from "dotenv";
import { io as createClient } from "socket.io-client";

// Load local server env (for MONGO_URI / REDIS_URL / JWT_SECRET) then isolate test DB
dotenv.config({ quiet: true });

const TEST_DB_NAME = `quizpulse_test_${Date.now()}`;
const rawMongoUri = process.env.MONGO_URI || "mongodb://127.0.0.1:27017/quizpulse";
const isolatedMongoUri = (() => {
  const url = new URL(rawMongoUri);
  url.pathname = `/${TEST_DB_NAME}`;
  return url.toString();
})();

process.env.MONGO_URI = isolatedMongoUri;
process.env.NODE_ENV = "test";
process.env.JWT_SECRET = process.env.JWT_SECRET || "integration-test-secret-32-chars-minimum";
process.env.CLIENT_URL = process.env.CLIENT_URL || "http://localhost:5173";
process.env.REDIS_URL = process.env.REDIS_URL || "redis://127.0.0.1:6379";
process.env.COMPLETED_ROOM_TTL_SECONDS = "900";
process.env.RESULT_PERSIST_TIMEOUT_MS = "3000";
process.env.RESULT_PERSIST_RETRY_INTERVAL_MS = "30000";

const { connectDB, disconnectDB } = await import("../src/config/db.js");
const { connectRedis, disconnectRedis, isRedisReady, requireRedisClient } = await import(
  "../src/config/redis.js"
);
const { disposeSocketResources, initSocket } = await import("../src/config/socket.js");
const { default: app } = await import("../src/app.js");
const { GameResult } = await import("../src/models/GameResult.js");
const { Quiz } = await import("../src/models/Quiz.js");
const { User } = await import("../src/models/User.js");
const { recoverActiveRoomTimers } = await import("../src/services/game.service.js");
const { persistGameResult, recoverUnpersistedResults, registerUnpersistedGameResult } =
  await import("../src/services/result.service.js");
const { isQuizInActiveGame, redisKeys } = await import("../src/services/room.service.js");
const mongoose = (await import("mongoose")).default;

let server;
let io;
let baseUrl;
let redis;
const createdRoomCodes = new Set();
const createdGameIds = new Set();
const createdPlayerIds = new Set();
const createdQuizIds = new Set();
const activeSockets = new Set();

function trackSocket(socket) {
  activeSockets.add(socket);
  socket.on("disconnect", () => activeSockets.delete(socket));
  return socket;
}

function connectSocket(cookieHeader = "") {
  return new Promise((resolve, reject) => {
    const socket = trackSocket(
      createClient(baseUrl, {
        transports: ["websocket"],
        extraHeaders: cookieHeader ? { Cookie: cookieHeader } : {},
        reconnection: false,
      })
    );
    const timeout = setTimeout(() => reject(new Error("Socket connect timeout")), 5000);
    socket.once("connect", () => {
      clearTimeout(timeout);
      resolve(socket);
    });
    socket.once("connect_error", (err) => {
      clearTimeout(timeout);
      reject(err);
    });
  });
}

function emitAck(socket, event, payload) {
  return new Promise((resolve, reject) => {
    const timeout = setTimeout(() => reject(new Error(`Ack timeout for ${event}`)), 5000);
    socket.emit(event, payload, (res) => {
      clearTimeout(timeout);
      resolve(res);
    });
  });
}

function waitForEvent(socket, event, predicate = () => true, timeoutMs = 5000) {
  return new Promise((resolve, reject) => {
    const timeout = setTimeout(() => {
      socket.off(event, onEvent);
      reject(new Error(`Event timeout waiting for ${event}`));
    }, timeoutMs);
    function onEvent(payload) {
      if (predicate(payload)) {
        clearTimeout(timeout);
        socket.off(event, onEvent);
        resolve(payload);
      }
    }
    socket.on(event, onEvent);
  });
}

async function apiFetch(pathname, { method = "GET", body, cookie } = {}) {
  const headers = {};
  if (body !== undefined) {
    headers["Content-Type"] = "application/json";
  }
  if (cookie) {
    headers.Cookie = cookie;
  }
  const response = await fetch(`${baseUrl}${pathname}`, {
    method,
    headers,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  const data = await response.json();
  const setCookie = response.headers.get("set-cookie");
  return { status: response.status, data, setCookie };
}

function extractCookiePair(setCookieHeader) {
  assert.ok(setCookieHeader, "Expected Set-Cookie header");
  return setCookieHeader.split(";")[0];
}

async function registerHost(name, email, password = "StrongPassword123") {
  const res = await apiFetch("/api/auth/register", {
    method: "POST",
    body: { name, email, password },
  });
  assert.equal(res.status, 201);
  return {
    user: res.data.data.user,
    cookie: extractCookiePair(res.setCookie),
  };
}

async function createQuizViaApi(cookie, payload) {
  const res = await apiFetch("/api/quizzes", {
    method: "POST",
    cookie,
    body: payload,
  });
  assert.equal(res.status, 201);
  createdQuizIds.add(res.data.data.quiz.id);
  return res.data.data.quiz;
}

async function cleanupTestRedis() {
  if (!isRedisReady()) {
    return;
  }
  const client = requireRedisClient();
  const pipeline = client.pipeline();
  for (const code of createdRoomCodes) {
    pipeline.del(
      redisKeys.room(code),
      redisKeys.players(code),
      redisKeys.nicknames(code),
      redisKeys.sessions(code),
      redisKeys.questions(code),
      redisKeys.answers(code),
      redisKeys.scores(code),
      redisKeys.stats(code),
      redisKeys.roomCode(code)
    );
    pipeline.srem(redisKeys.activeRooms(), code);
  }
  for (const gameId of createdGameIds) {
    pipeline.del(redisKeys.gameResult(gameId));
    pipeline.zrem(redisKeys.unpersistedGames(), gameId);
  }
  for (const pid of createdPlayerIds) {
    pipeline.del(redisKeys.playerSession(pid));
  }
  for (const qid of createdQuizIds) {
    pipeline.del(redisKeys.quizRooms(qid));
  }
  await pipeline.exec();
}

before(async () => {
  await connectDB();
  await Promise.all([User.init(), Quiz.init(), GameResult.init()]);

  connectRedis();
  const deadline = Date.now() + 8000;
  while (!isRedisReady() && Date.now() < deadline) {
    await new Promise((r) => setTimeout(r, 100));
  }
  assert.ok(isRedisReady(), "Redis must be running and ready for integration tests");
  redis = requireRedisClient();

  server = http.createServer(app);
  io = initSocket(server);
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const { port } = server.address();
  baseUrl = `http://127.0.0.1:${port}`;
});

after(async () => {
  for (const sock of activeSockets) {
    sock.disconnect();
  }
  await cleanupTestRedis();
  disposeSocketResources();
  if (io) {
    await new Promise((resolve) => io.close(resolve));
  }
  if (mongoose.connection?.db) {
    await mongoose.connection.db.dropDatabase();
  }
  await disconnectRedis();
  await disconnectDB();
});

describe("Phase 5 end-to-end integration", () => {
  let hostA;
  let hostB;
  let quizA;
  let persistedResultId;
  let firstGameId;
  let firstRoomCode;

  it("handles auth, quiz ownership, and health endpoint", async () => {
    const health = await apiFetch("/api/health");
    assert.equal(health.status, 200);
    assert.equal(health.data.data.status, "ok");

    hostA = await registerHost("Host A", "hosta@test.local");
    hostB = await registerHost("Host B", "hostb@test.local");

    const dup = await apiFetch("/api/auth/register", {
      method: "POST",
      body: { name: "Dup", email: "hosta@test.local", password: "StrongPassword123" },
    });
    assert.equal(dup.status, 409);

    quizA = await createQuizViaApi(hostA.cookie, {
      title: "Original Quiz Title",
      description: "Snapshot test quiz",
      questions: [
        {
          questionText: "Q1?",
          options: ["A", "B", "C", "D"],
          correctOptionIndex: 1,
          timeLimit: 10,
        },
        {
          questionText: "Q2?",
          options: ["W", "X", "Y", "Z"],
          correctOptionIndex: 3,
          timeLimit: 10,
        },
      ],
    });

    const otherHostGet = await apiFetch(`/api/quizzes/${quizA.id}`, { cookie: hostB.cookie });
    assert.equal(otherHostGet.status, 404);
  });

  it("runs full game, emits completion immediately, persists idempotently, applies 15-min grace TTL, and preserves quizTitle snapshot", async () => {
    const hostSocket = await connectSocket(hostA.cookie);
    const created = await emitAck(hostSocket, "room:create", { quizId: quizA.id });
    assert.equal(created.success, true);
    firstRoomCode = created.data.roomCode;
    createdRoomCodes.add(firstRoomCode);

    // Active room blocks quiz deletion
    const blockedDelete = await apiFetch(`/api/quizzes/${quizA.id}`, {
      method: "DELETE",
      cookie: hostA.cookie,
    });
    assert.equal(blockedDelete.status, 409);

    const p1Socket = await connectSocket();
    const p2Socket = await connectSocket();
    const p1Join = await emitAck(p1Socket, "room:join", {
      roomCode: firstRoomCode,
      nickname: "Alice",
    });
    const p2Join = await emitAck(p2Socket, "room:join", {
      roomCode: firstRoomCode,
      nickname: "Bob",
    });
    assert.equal(p1Join.success, true);
    assert.equal(p2Join.success, true);
    createdPlayerIds.add(p1Join.data.playerId);
    createdPlayerIds.add(p2Join.data.playerId);

    // Start game and verify unique gameId & no correctOptionIndex leakage
    const q1Promise = waitForEvent(p1Socket, "game:question");
    const started = await emitAck(hostSocket, "game:start", { roomCode: firstRoomCode });
    assert.equal(started.success, true);
    assert.ok(started.data.gameId);
    firstGameId = started.data.gameId;
    createdGameIds.add(firstGameId);

    const q1 = await q1Promise;
    assert.equal(Object.prototype.hasOwnProperty.call(q1, "correctOptionIndex"), false);

    // Rename quiz mid-game to verify quizTitle snapshot stays "Original Quiz Title"
    const renamed = await apiFetch(`/api/quizzes/${quizA.id}`, {
      method: "PUT",
      cookie: hostA.cookie,
      body: {
        title: "Renamed After Start",
        description: "",
        questions: quizA.questions.map((q) => ({
          questionText: q.questionText,
          options: q.options,
          correctOptionIndex: q.correctOptionIndex,
          timeLimit: q.timeLimit,
        })),
      },
    });
    assert.equal(renamed.status, 200);

    // Answer Q1 (Alice correct, Bob wrong)
    const p1RevealPromise = waitForEvent(p1Socket, "game:answer-reveal");
    const p1PrivateResultPromise = waitForEvent(p1Socket, "game:answer-result");
    const a1 = await emitAck(p1Socket, "game:submit-answer", {
      roomCode: firstRoomCode,
      questionIndex: 0,
      selectedOptionIndex: 1,
    });
    assert.equal(a1.success, true);

    const dupAnswer = await emitAck(p1Socket, "game:submit-answer", {
      roomCode: firstRoomCode,
      questionIndex: 0,
      selectedOptionIndex: 0,
    });
    assert.equal(dupAnswer.success, false);
    assert.equal(dupAnswer.error.code, "ALREADY_ANSWERED");

    const a2 = await emitAck(p2Socket, "game:submit-answer", {
      roomCode: firstRoomCode,
      questionIndex: 0,
      selectedOptionIndex: 0,
    });
    assert.equal(a2.success, true);

    const p1Reveal = await p1RevealPromise;
    const p1Result = await p1PrivateResultPromise;
    assert.equal(p1Reveal.correctOptionIndex, 1);
    assert.equal(p1Result.pointsEarned, 100);

    // Advance to Q2
    const q2Promise = waitForEvent(p1Socket, "game:question", (q) => q.questionIndex === 1);
    const adv = await emitAck(hostSocket, "game:next-question", {
      roomCode: firstRoomCode,
      expectedQuestionIndex: 0,
    });
    assert.equal(adv.success, true);
    await q2Promise;

    // Both answer Q2 (Alice correct, Bob leaves without answering)
    const reveal2Promise = waitForEvent(hostSocket, "game:answer-reveal", (r) => r.questionIndex === 1);
    await emitAck(p1Socket, "game:submit-answer", {
      roomCode: firstRoomCode,
      questionIndex: 1,
      selectedOptionIndex: 3,
    });
    const leaveRes = await emitAck(p2Socket, "room:leave", {});
    assert.equal(leaveRes.success, true);
    await reveal2Promise;

    // Complete game: verify immediate game:completed (persisted: false) followed by game:result-persisted
    const completedPromise = waitForEvent(hostSocket, "game:completed");
    const persistedPromise = waitForEvent(hostSocket, "game:result-persisted");

    const finishAck = await emitAck(hostSocket, "game:next-question", {
      roomCode: firstRoomCode,
      expectedQuestionIndex: 1,
    });
    assert.equal(finishAck.success, true);
    assert.equal(finishAck.data.action, "COMPLETED");

    const completedEvent = await completedPromise;
    assert.equal(completedEvent.gameId, firstGameId);
    assert.equal(completedEvent.persisted, false);
    assert.equal(completedEvent.resultId, null);

    const persistedEvent = await persistedPromise;
    assert.equal(persistedEvent.gameId, firstGameId);
    assert.equal(persistedEvent.persisted, true);
    assert.ok(persistedEvent.resultId);
    persistedResultId = persistedEvent.resultId;

    // Confirm removed from unpersisted sorted set and 15-min grace TTL applied across keys
    const scoreInUnpersisted = await redis.zscore(redisKeys.unpersistedGames(), firstGameId);
    assert.equal(scoreInUnpersisted, null);

    const keysToCheck = [
      redisKeys.gameResult(firstGameId),
      redisKeys.room(firstRoomCode),
      redisKeys.players(firstRoomCode),
      redisKeys.sessions(firstRoomCode),
      redisKeys.questions(firstRoomCode),
      redisKeys.scores(firstRoomCode),
      redisKeys.stats(firstRoomCode),
      redisKeys.roomCode(firstRoomCode),
      redisKeys.playerSession(p1Join.data.playerId),
    ];
    for (const key of keysToCheck) {
      const ttl = await redis.ttl(key);
      assert.ok(ttl > 0 && ttl <= 900, `Expected grace TTL <= 900 for ${key}, got ${ttl}`);
    }

    // Repeated / concurrent persistence must NOT create duplicates
    await Promise.all([
      persistGameResult(io, firstGameId),
      persistGameResult(io, firstGameId),
    ]);
    const docCount = await GameResult.countDocuments({ gameId: firstGameId });
    assert.equal(docCount, 1);

    // Player Alice can still refresh results via game:reconnect during the 15-min grace window
    const p1ReconnectSocket = await connectSocket();
    const reconnected = await emitAck(p1ReconnectSocket, "game:reconnect", {
      roomCode: firstRoomCode,
      playerId: p1Join.data.playerId,
      sessionToken: p1Join.data.sessionToken,
    });
    assert.equal(reconnected.success, true);
    assert.equal(reconnected.data.game.results.persisted, true);
    assert.equal(reconnected.data.game.results.resultId, persistedResultId);

    // Departed player Bob cannot reconnect (session invalidated)
    const bobReconnect = await emitAck(p1ReconnectSocket, "game:reconnect", {
      roomCode: firstRoomCode,
      playerId: p2Join.data.playerId,
      sessionToken: p2Join.data.sessionToken,
    });
    assert.equal(bobReconnect.success, false);
    assert.equal(bobReconnect.error.code, "INVALID_SESSION");

    // Delete quiz now that game is COMPLETED — history must still show quizTitle snapshot
    const deletedQuiz = await apiFetch(`/api/quizzes/${quizA.id}`, {
      method: "DELETE",
      cookie: hostA.cookie,
    });
    assert.equal(deletedQuiz.status, 200);

    const detail = await apiFetch(`/api/results/${persistedResultId}`, {
      cookie: hostA.cookie,
    });
    assert.equal(detail.status, 200);
    assert.equal(detail.data.data.result.quizTitle, "Original Quiz Title");
    assert.equal(detail.data.data.result.gameId, firstGameId);

    // Verify no private session tokens or hashes leaked in API response
    const rawDetailJson = JSON.stringify(detail.data);
    assert.equal(rawDetailJson.includes(p1Join.data.sessionToken), false);
    assert.equal(rawDetailJson.includes("sessionToken"), false);
    assert.equal(rawDetailJson.includes("sessionHash"), false);
    assert.equal(rawDetailJson.includes("password"), false);

    hostSocket.disconnect();
    p1Socket.disconnect();
    p2Socket.disconnect();
    p1ReconnectSocket.disconnect();
  });

  it("enforces host-only auth, 404 ownership isolation, and pagination on /api/results", async () => {
    const unauthList = await apiFetch("/api/results");
    assert.equal(unauthList.status, 401);

    const unauthDetail = await apiFetch(`/api/results/${persistedResultId}`);
    assert.equal(unauthDetail.status, 401);

    const malformed = await apiFetch("/api/results/not-a-valid-id", { cookie: hostA.cookie });
    assert.equal(malformed.status, 400);
    assert.equal(malformed.data.error.code, "INVALID_RESULT_ID");

    const otherHostDetail = await apiFetch(`/api/results/${persistedResultId}`, {
      cookie: hostB.cookie,
    });
    assert.equal(otherHostDetail.status, 404);
    assert.equal(otherHostDetail.data.error.code, "RESULT_NOT_FOUND");

    const missingDetail = await apiFetch("/api/results/507f1f77bcf86cd799439011", {
      cookie: hostA.cookie,
    });
    assert.equal(missingDetail.status, 404);

    // Insert a second GameResult directly for pagination check
    const secondGameId = `game-page-${Date.now()}`;
    createdGameIds.add(secondGameId);
    await GameResult.create({
      gameId: secondGameId,
      roomCode: "ZZ99AA",
      quiz: quizA.id,
      quizTitle: "Second Result",
      host: hostA.user.id,
      startedAt: new Date(Date.now() - 5000),
      completedAt: new Date(),
      totalQuestions: 1,
      totalPlayers: 0,
      players: [],
    });

    const page1 = await apiFetch("/api/results?page=1&limit=1", { cookie: hostA.cookie });
    assert.equal(page1.status, 200);
    assert.equal(page1.data.data.results.length, 1);
    assert.equal(page1.data.data.pagination.total, 2);
    assert.equal(page1.data.data.pagination.totalPages, 2);
    assert.equal(page1.data.data.pagination.hasNextPage, true);
    assert.equal(page1.data.data.pagination.hasPrevPage, false);

    const page2 = await apiFetch("/api/results?page=2&limit=1", { cookie: hostA.cookie });
    assert.equal(page2.status, 200);
    assert.equal(page2.data.data.results.length, 1);
    assert.equal(page2.data.data.pagination.hasNextPage, false);
    assert.equal(page2.data.data.pagination.hasPrevPage, true);

    const badLimit = await apiFetch("/api/results?limit=101", { cookie: hostA.cookie });
    assert.equal(badLimit.status, 400);
    assert.equal(badLimit.data.error.code, "INVALID_PAGINATION");
  });

  it("handles persistence failure with exponential backoff, retains Redis data, and recovers safely without overwriting reused room codes", async () => {
    const failedGameId = `game-fail-${Date.now()}`;
    const reusedRoomCode = "REUS22";
    createdGameIds.add(failedGameId);
    createdRoomCodes.add(reusedRoomCode);

    // Register unpersisted game snapshot for an older game on room code REUS22
    await registerUnpersistedGameResult({
      gameId: failedGameId,
      roomCode: reusedRoomCode,
      hostId: hostA.user.id,
      quizId: quizA.id,
      quizTitle: "Recovered After Outage",
      startedAt: Date.now() - 20000,
      completedAt: Date.now() - 1000,
      totalQuestions: 1,
      totalPlayers: 1,
      players: [
        {
          playerId: "p-recover-1",
          nickname: "Riya",
          score: 100,
          correctAnswers: 1,
          wrongAnswers: 0,
          unanswered: 0,
          rank: 1,
        },
      ],
    });

    // Simulate a NEW room reusing the same room code with a different gameId
    await redis.hset(redisKeys.room(reusedRoomCode), {
      roomCode: reusedRoomCode,
      gameId: "different-newer-game-id",
      status: "WAITING",
    });
    await redis.expire(redisKeys.room(reusedRoomCode), 3600);

    // Fail persistence once and verify backoff + retention
    const failOutcome = await persistGameResult(io, failedGameId, {
      persistFn: async () => {
        throw new Error("Simulated MongoDB outage");
      },
    });
    assert.equal(failOutcome.persisted, false);
    assert.equal(failOutcome.attempts, 1);

    const retryScore = Number(await redis.zscore(redisKeys.unpersistedGames(), failedGameId));
    assert.ok(retryScore > Date.now() + 10000, "Retry score should reflect backoff delay");

    const snapshotTtl = await redis.ttl(redisKeys.gameResult(failedGameId));
    assert.ok(snapshotTtl > 900, "Unpersisted snapshot should keep full TTL");

    // Make game due and run recovery sweep
    const sweep = await recoverUnpersistedResults(io, { nowMs: retryScore + 1000 });
    assert.equal(sweep.succeeded, 1);

    // Confirm persisted in MongoDB and newer room's TTL was NOT shortened!
    const saved = await GameResult.findOne({ gameId: failedGameId }).lean();
    assert.ok(saved);
    assert.equal(saved.quizTitle, "Recovered After Outage");

    const newRoomTtl = await redis.ttl(redisKeys.room(reusedRoomCode));
    assert.ok(newRoomTtl > 1000, `Reused room TTL should stay untouched, got ${newRoomTtl}`);
  });

  it("prunes stale abandoned room references without persisting GameResults", async () => {
    const staleCode = "STALE9";
    const staleQuizId = "507f1f77bcf86cd799439099";
    createdQuizIds.add(staleQuizId);

    const beforeCount = await GameResult.countDocuments({});
    await redis.sadd(redisKeys.activeRooms(), staleCode);
    await redis.sadd(redisKeys.quizRooms(staleQuizId), staleCode);

    await recoverActiveRoomTimers(io);
    const activeAfter = await redis.sismember(redisKeys.activeRooms(), staleCode);
    assert.equal(activeAfter, 0);

    const inActiveGame = await isQuizInActiveGame(staleQuizId);
    assert.equal(inActiveGame, false);
    const quizSetAfter = await redis.scard(redisKeys.quizRooms(staleQuizId));
    assert.equal(quizSetAfter, 0);

    const afterCount = await GameResult.countDocuments({});
    assert.equal(afterCount, beforeCount);
  });
});

import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import path from "node:path";
import { describe, it } from "node:test";
import { fileURLToPath } from "node:url";

// Ensure minimal env vars exist before importing env-dependent modules
process.env.MONGO_URI ||= "mongodb://127.0.0.1:27017/quizpulse_unit_unused";
process.env.JWT_SECRET ||= "unit-test-secret-that-is-at-least-32-chars-long";
process.env.CLIENT_URL ||= "http://localhost:5173";

const { parseDurationToMs } = await import("../src/config/env.js");
const { buildCompetitionLeaderboard } = await import("../src/services/game.service.js");
const { computeRetryBackoffMs } = await import("../src/services/result.service.js");
const { validateNextQuestionPayload, validateStartGamePayload, validateSubmitAnswerPayload } =
  await import("../src/validators/game.validator.js");
const { validateQuizId, validateQuizInput } = await import("../src/validators/quiz.validator.js");
const { validateResultId, validateResultsPagination } = await import(
  "../src/validators/result.validator.js"
);
const { validateJoinRoomPayload, validateReconnectPayload, validateRoomCodePayload } =
  await import("../src/validators/room.validator.js");

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const serverRoot = path.resolve(__dirname, "..");

describe("env & config validation", () => {
  it("parses JWT duration strings and numeric seconds", () => {
    assert.equal(parseDurationToMs("7d"), 7 * 24 * 60 * 60 * 1000);
    assert.equal(parseDurationToMs("24h"), 24 * 60 * 60 * 1000);
    assert.equal(parseDurationToMs("3600"), 3600 * 1000);
    assert.equal(parseDurationToMs(120), 120 * 1000);
    assert.throws(() => parseDurationToMs("invalid"));
    assert.throws(() => parseDurationToMs("0s"));
  });

  it("enforces minimum 32-char JWT_SECRET in production", () => {
    const result = spawnSync(
      process.execPath,
      ["-e", "import('./src/config/env.js')"],
      {
        cwd: serverRoot,
        env: {
          ...process.env,
          NODE_ENV: "production",
          JWT_SECRET: "too-short-secret",
          MONGO_URI: "mongodb://127.0.0.1:27017/quizpulse_test",
          CLIENT_URL: "https://quizpulse.example.com",
        },
        encoding: "utf8",
      }
    );
    assert.notEqual(result.status, 0);
    assert.match(result.stderr, /at least 32 characters/i);
  });
});

describe("quiz validators", () => {
  it("accepts draft quiz with zero questions and defaults description to empty string", () => {
    const parsed = validateQuizInput({ title: "  Draft Quiz  " });
    assert.equal(parsed.title, "Draft Quiz");
    assert.equal(parsed.description, "");
    assert.deepEqual(parsed.questions, []);
  });

  it("defaults omitted timeLimit to 20 and validates unique options", () => {
    const parsed = validateQuizInput({
      title: "JS",
      questions: [
        {
          questionText: "2+2?",
          options: ["1", "2", "3", "4"],
          correctOptionIndex: 3,
        },
      ],
    });
    assert.equal(parsed.questions[0].timeLimit, 20);

    assert.throws(
      () =>
        validateQuizInput({
          title: "Dup",
          questions: [
            {
              questionText: "Q",
              options: ["A", "a", "B", "C"],
              correctOptionIndex: 0,
            },
          ],
        }),
      (err) => err.statusCode === 400
    );
  });

  it("validates strict 24-hex ObjectIds", () => {
    assert.equal(validateQuizId("507f1f77bcf86cd799439011"), "507f1f77bcf86cd799439011");
    assert.throws(() => validateQuizId("not-an-id"), (err) => err.code === "INVALID_QUIZ_ID");
  });
});

describe("room & nickname validators", () => {
  it("normalizes room codes and supports Unicode combining marks in nicknames", () => {
    assert.equal(validateRoomCodePayload({ roomCode: " ab23cd " }).roomCode, "AB23CD");
    const joined = validateJoinRoomPayload({ roomCode: "ab23cd", nickname: "  आदित्य   99  " });
    assert.equal(joined.roomCode, "AB23CD");
    assert.equal(joined.nickname, "आदित्य 99");
  });

  it("rejects unsafe nicknames and incomplete reconnect payloads", () => {
    assert.throws(
      () => validateJoinRoomPayload({ roomCode: "AB23CD", nickname: "<script>" }),
      (err) => err.code === "INVALID_NICKNAME"
    );
    assert.throws(
      () => validateReconnectPayload({ roomCode: "AB23CD", playerId: "p1" }),
      (err) => err.code === "INVALID_SESSION" || err.code === "INVALID_PAYLOAD"
    );
  });
});

describe("game validators", () => {
  it("validates game:start, game:submit-answer, and game:next-question", () => {
    assert.equal(validateStartGamePayload({ roomCode: "ab23cd" }).roomCode, "AB23CD");
    const answer = validateSubmitAnswerPayload({
      roomCode: "ab23cd",
      questionIndex: 0,
      selectedOptionIndex: 2,
    });
    assert.deepEqual(answer, {
      roomCode: "AB23CD",
      questionIndex: 0,
      selectedOptionIndex: 2,
    });
    assert.throws(
      () =>
        validateSubmitAnswerPayload({
          roomCode: "AB23CD",
          questionIndex: 0,
          selectedOptionIndex: 4,
        }),
      (err) => err.code === "INVALID_ANSWER"
    );
    assert.deepEqual(
      validateNextQuestionPayload({ roomCode: "ab23cd", expectedQuestionIndex: 1 }),
      { roomCode: "AB23CD", expectedQuestionIndex: 1 }
    );
  });
});

describe("result validators & backoff", () => {
  it("validates resultId and pagination bounds", () => {
    assert.equal(validateResultId("507f1f77bcf86cd799439011"), "507f1f77bcf86cd799439011");
    assert.throws(() => validateResultId("bad-id"), (err) => err.code === "INVALID_RESULT_ID");

    assert.deepEqual(validateResultsPagination({}), { page: 1, limit: 20 });
    assert.deepEqual(validateResultsPagination({ page: "3", limit: "50" }), { page: 3, limit: 50 });
    assert.throws(
      () => validateResultsPagination({ page: "0" }),
      (err) => err.code === "INVALID_PAGINATION"
    );
    assert.throws(
      () => validateResultsPagination({ limit: "101" }),
      (err) => err.code === "INVALID_PAGINATION"
    );
  });

  it("computes capped exponential retry backoff", () => {
    assert.equal(computeRetryBackoffMs(1, 30000, 300000), 30000);
    assert.equal(computeRetryBackoffMs(2, 30000, 300000), 60000);
    assert.equal(computeRetryBackoffMs(3, 30000, 300000), 120000);
    assert.equal(computeRetryBackoffMs(4, 30000, 300000), 240000);
    assert.equal(computeRetryBackoffMs(5, 30000, 300000), 300000);
    assert.equal(computeRetryBackoffMs(10, 30000, 300000), 300000);
  });
});

describe("competition ranking", () => {
  it("assigns equal ranks on ties and skips occupied ranks (1, 1, 3, 4)", () => {
    const records = [
      { playerId: "p1", nickname: "Alpha", connected: true, left: false },
      { playerId: "p2", nickname: "Beta", connected: true, left: false },
      { playerId: "p3", nickname: "Gamma", connected: false, left: true },
      { playerId: "p4", nickname: "Delta", connected: true, left: false },
    ];
    const scores = new Map([
      ["p1", 200],
      ["p2", 200],
      ["p3", 100],
      ["p4", 0],
    ]);
    const stats = new Map([
      ["p1", { correctAnswers: 2, wrongAnswers: 0, unanswered: 0 }],
      ["p2", { correctAnswers: 2, wrongAnswers: 0, unanswered: 0 }],
      ["p3", { correctAnswers: 1, wrongAnswers: 0, unanswered: 1 }],
      ["p4", { correctAnswers: 0, wrongAnswers: 2, unanswered: 0 }],
    ]);

    const board = buildCompetitionLeaderboard(records, scores, stats, { includeStats: true });
    assert.deepEqual(
      board.map((row) => ({ id: row.playerId, score: row.score, rank: row.rank, left: row.left })),
      [
        { id: "p1", score: 200, rank: 1, left: false },
        { id: "p2", score: 200, rank: 1, left: false },
        { id: "p3", score: 100, rank: 3, left: true },
        { id: "p4", score: 0, rank: 4, left: false },
      ]
    );
  });
});

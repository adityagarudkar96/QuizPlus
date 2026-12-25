# Memory — Phase 4 Live Quiz Gameplay

Last updated: 2026-12-25 21:22 IST

## What was built

- **Phases 1–3 baseline (preserved & verified):**
  - Phase 1: Express 5 + Socket.IO single HTTP server (`server/src/{app,server}.js`, `config/{env,db,redis,socket}.js`), `User` model, host auth APIs (`/api/auth/{register,login,me,logout}` with HTTP-only cookie), `GET /api/health` (`200 ok` / `503 degraded` / `503 unavailable`), rate limiting, CORS, React/Vite/Tailwind v4 client (`AuthContext.jsx`, `useAuth.js`, `AuthLayout.jsx`, `LoginPage.jsx`, `RegisterPage.jsx`, route guards, `LoadingScreen.jsx`).
  - Phase 2: `Quiz` model (`createdBy` index, embedded `questionSchema`), `/api/quizzes` CRUD (`quiz.{validator,service,controller,routes}.js`), draft quizzes (`questions: []`), `HostLayout.jsx`, `DashboardPage.jsx`, `QuizEditorPage.jsx`, `QuizCard.jsx`, `QuestionCard.jsx`, `DeleteQuizModal.jsx`.
  - Phase 3: Redis room/player/session/nickname/reservation/quiz-index architecture (`room.service.js`, `room.validator.js`, `room.handler.js`, `socketAuth.middleware.js`, `socketRateLimit.js`), `isQuizInActiveGame(quizId)` wired to Redis with fail-safe `503`, `room:create`/`room:rejoin`/`room:close`/`room:join`/`room:leave`/`game:reconnect`/guarded `disconnect`, `JoinRoomPage.jsx`, `HostLobbyPage.jsx`, `PlayerLobbyPage.jsx`, room components, and `localStorage` + `sessionStorage` multi-player session handling.
- **Phase 4 Backend (`server/src/`):**
  - Created `validators/game.validator.js`, `services/game.service.js`, and `sockets/handlers/game.handler.js`.
  - Modified `utils/constants.js` (`ROOM_STATUS.QUESTION_REVEAL`, `POINTS_CORRECT = 100`, `POINTS_INCORRECT = 0`, `POINTS_UNANSWERED = 0`, `OPTION_COUNT = 4`, `TIMER_HEARTBEAT_MS = 5000`), `config/env.js` (`gameSubmitAnswer` rate limit: 10 / 10s / socket), `config/redis.js` (`setOnRedisReady` hook), `config/socket.js` (register game handlers, startup/Redis-ready recovery, `disposeAllGameTimers()`), `services/room.service.js` (`activeRooms`, `questions`, `answers`, `scores`, `stats` keys, TTL refresh/cleanup, mid-game `LEAVE_ROOM_SCRIPT`, `left`, `eligiblePlayers`, `totalPlayers`, exported helpers), and `sockets/handlers/room.handler.js` (game snapshots on `room:rejoin`/`game:reconnect`, ownership/session check before lazy deadline enforcement, mid-game leave progress broadcast + `tryCloseQuestion`).
  - Implemented atomic Lua scripts: `START_GAME_SCRIPT`, `SUBMIT_ANSWER_SCRIPT`, `CLOSE_QUESTION_SCRIPT`, and `NEXT_QUESTION_SCRIPT`.
- **Phase 4 Frontend (`client/src/`):**
  - Created `services/game.service.js`, `hooks/useCountdown.js`, and `components/game/{QuestionTimerBar,AnswerOptionGrid,AnswerProgressBar,AnswerRevealPanel,LeaderboardPanel,FinalResultsPanel}.jsx`.
  - Modified `services/room.service.js` (exported `emitWithAck`), `pages/host/HostLobbyPage.jsx`, and `pages/player/PlayerLobbyPage.jsx` to transition declaratively across `WAITING` → `QUESTION_ACTIVE` → `QUESTION_REVEAL` → `COMPLETED` on existing routes (`/host/rooms/:roomCode` and `/play/:roomCode`).
- **Docs & registries updated:** `docs/API_AND_SOCKET_CONTRACTS.md`, `docs/DATABASE_AND_REDIS_DESIGN.md`, `ui-registry.md`, and `PROJECT_PROGRESS.md`.

## Decisions made

- **Phase 1–3 decisions locked:** MongoDB required fail-fast before listen (`User.init()`, `Quiz.init()`); Redis non-blocking (`503 REDIS_UNAVAILABLE`); HTTP-only cookie host auth; draft quizzes allowed; strict 24-hex ObjectId (`400 INVALID_QUIZ_ID`) and ownership-filtered queries (`404 QUIZ_NOT_FOUND`); 6-char room codes with atomic `SET NX EX`; max 100 players; SHA-256 hashed player session tokens; dark slate & indigo UI baseline in `ui-registry.md`.
- **Phase 4 decisions locked:**
  - **Redis key style & timestamps:** Match Phase 3 keys without `{code}` hash tags (`quizpulse:rooms:active`, `quizpulse:room:<CODE>:{questions,answers,scores,stats}`). All gameplay timestamps (`startedAt`, `questionStartedAt`, `questionEndsAt`, `questionClosedAt`, `completedAt`, `endsAt`, `serverNow`) are numeric Unix epoch milliseconds.
  - **Room lifecycle:** `WAITING` → `QUESTION_ACTIVE` → `QUESTION_REVEAL` → (`QUESTION_ACTIVE` …) → `COMPLETED` (`CLOSED` from `WAITING` only).
  - **Immutable quiz snapshot:** Copied into `quizpulse:room:<CODE>:questions` at `game:start` so active gameplay never queries MongoDB per question and mid-game DB edits cannot affect running games.
  - **`totalPlayers` vs `eligiblePlayers`:** `totalPlayers` counts all participants (including `left: true`) for leaderboards, `answerStats`, and final results. `eligiblePlayers` counts only `left !== true` participants for `game:answer-submitted` progress and early closure.
  - **Departed-player handling:** Leaving in `WAITING` removes completely. Leaving in `QUESTION_ACTIVE`/`QUESTION_REVEAL` invalidates session and sets `left: true, connected: false, activeSocketId: null` while preserving score, stats, and pre-leave answers; missed/subsequent questions increment `unanswered` (`correctAnswers + wrongAnswers + unanswered === totalQuestions`).
  - **Independent atomic closure:** `CLOSE_QUESTION_SCRIPT` recalculates `eligiblePlayers` and `answeredEligible` inside Lua (never trusts caller booleans) and closes immediately if deadline expired, all eligible players answered, or `eligiblePlayers === 0`. Updates `scores` (`100` / `0` / `0`, no speed bonus) and `stats` atomically at closure only.
  - **Atomic progression & retention:** `game:next-question` requires `{ roomCode, expectedQuestionIndex }` and verifies host ownership, `QUESTION_REVEAL`, and `currentQuestion`. Clears **only** `answers` when advancing. On `COMPLETED`, removes room from `quizpulse:rooms:active` and `quizpulse:quiz:<quizId>:rooms` (unblocking quiz deletion) while preserving all Redis keys until TTL expiry.
  - **Privacy:** `game:question` never includes `correctOptionIndex`. `game:answer-result` is emitted strictly to each player's own `activeSocketId`. `myAnswer` on reconnect only reflects the authenticated player.
  - **Timer recovery:** `quizpulse:rooms:active` tracks `QUESTION_ACTIVE` rooms; `recoverActiveRoomTimers(io)` runs on startup and Redis `ready` (closes overdue questions immediately, re-arms pending ones; ignores `QUESTION_REVEAL` and `COMPLETED`).
  - **Phase 4 / Phase 5 boundary:** No MongoDB `GameResult` model and no `/api/results` routes in Phase 4. Phase 5 owns persistence, history APIs, and post-persistence Redis cleanup.

## Problems solved

- **Ownership/session check before lazy deadline enforcement:** In `room.handler.js`, `rejoinHostRoom` / `reconnectPlayer` verify ownership or player session *before* running `ensureDeadlineEnforced` so unauthorized callers cannot trigger state checks on arbitrary room codes.
- **Zero answer/timing drift in `oxlint`:** `useCountdown.js` uses a 200ms tick counter with derived `computeRemaining(endsAt, clockOffsetMs, timeLimitSeconds)` rather than synchronous `setState` in `useEffect`, keeping `oxlint` at 0 warnings / 0 errors.
- **Phase 3 Unicode fix (retained):** `NICKNAME_ALLOWED_REGEX` includes `\p{M}` for Devanagari/combining marks.

## Current state

- **Phases 1–4 are complete and verified:**
  - `node --check` on all `server/src/**/*.js`: **Passed** (34 files, exit code 0).
  - Client `npm run lint` (`oxlint`): **Passed** (0 warnings, 0 errors, 40 files, 113ms).
  - Client `npm run build` (`vite build`): **Passed** (611ms).
  - `scratch/test_phase4.mjs` (isolated DB dropped, Redis cleaned): **Passed (`ALL_PHASE4_TESTS_PASSED`)** — auth/empty/double-start, quiz snapshot immutability, zero answer leakage, concurrent/duplicate/late/post-leave answers, departed answered vs unanswered stats, disconnected eligible player waiting, private `game:answer-result` isolation, restart during `QUESTION_REVEAL`, duplicate `game:next-question`, `COMPLETED` retention + delete unblocked + restore, `eligiblePlayers === 0` auto-close, overdue timer recovery.
  - `scratch/test_phase4_scale.mjs` (isolated DB dropped, Redis cleaned): **Passed (`ALL_PHASE4_SCALE_TESTS_PASSED (100-player answer burst closed in 368ms)`)** — competition ranking ties (`200, 200, 100, 0` → `1, 1, 3, 4`), pending timer re-arm from `quizpulse:rooms:active`, 100-player concurrent `game:submit-answer` burst (all 100 accepted, exact `60 / 40 / 0`, closed once).
- **Phase 5 not started** (no `GameResult`, `/api/results`, Dockerfiles/Compose, or deployment).
- **Known minor review notes (non-blocking):**
  - Historical `questionStartedAt`/`questionEndsAt` remain in room hash after `COMPLETED` (ignored).
  - 5s `game:timer` heartbeat may fire once right as a 5s question closes (ignored outside `QUESTION_ACTIVE`).
  - `game:start` and `game:next-question` rely on host auth + atomic Lua guards (no dedicated rate limit).
- **Pending user-setup / manual items:**
  - Manual multi-tab browser walkthrough of Phases 1–4 not run yet.
  - Git repository not initialized yet (`git init`).
  - Confirm `server/.env` and `client/.env` are populated before running `npm run dev`.

## Next session starts with

1. Optionally run a quick manual multi-tab browser walkthrough of Phase 4 (`Host room` → join 2+ tabs → `Start game` → answer & leave mid-game → refresh during `QUESTION_ACTIVE` / `QUESTION_REVEAL` / `COMPLETED` → `Next question` → `Finish game`).
2. Run `/architect` for **Phase 5 — Results, Reliability, Testing, and Deployment** (MongoDB `GameResult` model, idempotent persistence before Redis cleanup, `/api/results` & `/api/results/:resultId`, Dockerfiles/Compose, persistent automated test suite, and deployment).

## Open questions

- When to initialize Git (`git init`) and commit Phases 1–4.
- Deferred minor Phase 1 items: enforce minimum `JWT_SECRET` length in prod, optional active Redis `PING` on `/api/health`, unref'd safety timeout in graceful shutdown (`server/src/server.js`).

# QuizPulse — Database and Redis Design

**Document:** 03_DATABASE_AND_REDIS_DESIGN.md  
**Version:** 1.0  
**Status:** Initial Database Design  
**Project:** QuizPulse

---

# 1. Database Architecture

QuizPulse uses two data-storage systems.

| Database | Purpose | Data lifetime |
|---|---|---|
| MongoDB | Permanent application data | Persistent |
| Redis | Active multiplayer game data | Temporary |

### MongoDB stores

- Host accounts.
- Quizzes.
- Quiz questions and options.
- Correct answers.
- Completed game results.
- Final player scores and rankings.

### Redis stores

- Active rooms.
- Room codes and room status.
- Active player sessions.
- Player connection information.
- Current question and game progress.
- Submitted answers.
- Temporary scores.
- Leaderboard state.
- Timer information.

**Never use Redis as the only storage for completed game results.**

---

# 2. MongoDB Database Design

Database name: `quizpulse`

The initial application will use three main collections:

1. `users`
2. `quizzes`
3. `gameresults`

## 2.1 Users Collection

Stores host account information.

### Schema

```js
{
  _id: ObjectId,

  name: String,

  email: String,

  password: String,

  createdAt: Date,

  updatedAt: Date
}
```

### Field descriptions

| Field | Description |
|---|---|
| `_id` | Unique host identifier |
| `name` | Host's display name |
| `email` | Unique email address |
| `password` | bcrypt password hash |
| `createdAt` | Account creation timestamp |
| `updatedAt` | Last account update timestamp |

### Rules

- Email must be unique.
- Password must be hashed using bcrypt.
- Never store plain-text passwords.
- Never return the password hash in API responses.
- Add timestamps through Mongoose.
- Validate email and password on the backend.

---

## 2.2 Quizzes Collection

Stores quizzes created by hosts.

A quiz contains multiple questions, and every question contains exactly four answer options.

### Schema

```js
{
  _id: ObjectId,

  title: String,

  description: String,

  createdBy: ObjectId, // Reference to User

  questions: [
    {
      questionText: String,

      options: [
        String,
        String,
        String,
        String
      ],

      correctOptionIndex: Number,

      timeLimit: Number
    }
  ],

  createdAt: Date,

  updatedAt: Date
}
```

### Field descriptions

| Field | Description |
|---|---|
| `_id` | Unique quiz identifier |
| `title` | Quiz title |
| `description` | Optional quiz description |
| `createdBy` | Host who created the quiz |
| `questions` | Array of quiz questions |
| `questionText` | Question content |
| `options` | Exactly four answer options |
| `correctOptionIndex` | Correct option position: 0–3 |
| `timeLimit` | Time allowed for answering, in seconds |
| `createdAt` | Creation timestamp |
| `updatedAt` | Last update timestamp |

### Example question

```js
{
  questionText: "Which language runs in a browser?",

  options: [
    "Python",
    "Java",
    "JavaScript",
    "C++"
  ],

  correctOptionIndex: 2,

  timeLimit: 20
}
```

The `correctOptionIndex` uses zero-based indexing.

For example:

- 0 = First option
- 1 = Second option
- 2 = Third option
- 3 = Fourth option

### Quiz validation rules

1. A quiz must have a trimmed title between 1 and 120 characters.
2. Description is optional, trimmed, 0–500 characters, and defaults to `""` (omitted descriptions clear to `""` on full-replacement `PUT`).
3. Draft quizzes may be saved with zero questions (`questions: []`); a quiz must contain at least one valid question before it can be used to create a room (enforced in Phase 3).
4. Every question must have trimmed question text between 1 and 500 characters.
5. Every question must contain exactly four trimmed non-empty options, each 1–200 characters, with no duplicates (case-insensitive after trimming).
6. Exactly one correct option must be selected, with `correctOptionIndex` as an integer between 0 and 3.
7. Every question must have an integer `timeLimit` between 5 and 120 seconds, defaulting to 20 when omitted.
8. A host can only view, edit, or delete their own quizzes (ownership-filtered queries return `404 QUIZ_NOT_FOUND` for missing or other hosts' quizzes).
9. There is no fixed maximum number of questions per quiz (protected by field bounds and the 1 MB Express JSON body limit).

### Important security rule

The correct answer must never be exposed to players during an active question.

The backend must retrieve the full quiz from MongoDB but send players only the question text, options, and permitted question metadata.

---

## 2.3 GameResults Collection

Stores completed game information.

A separate game result document will be created for every completed game session.

### Schema

```js
{
  _id: ObjectId,

  gameId: String, // Unique per-game session ID generated at game:start

  roomCode: String,

  quiz: ObjectId, // Reference to Quiz

  quizTitle: String, // Snapshot so history remains readable if quiz is edited/deleted

  host: ObjectId, // Reference to User

  startedAt: Date,

  completedAt: Date,

  totalQuestions: Number,

  totalPlayers: Number,

  players: [
    {
      playerId: String,

      nickname: String,

      score: Number,

      correctAnswers: Number,

      wrongAnswers: Number,

      unanswered: Number,

      rank: Number
    }
  ],

  createdAt: Date
}
```

### Field descriptions

| Field | Description |
|---|---|
| `gameId` | Unique identifier generated when `game:start` succeeds (idempotency key, never `roomCode`) |
| `roomCode` | Room code used for the game (may be reused by future sessions after expiry) |
| `quiz` | Reference to the original quiz |
| `quizTitle` | Snapshot of the quiz title at game start |
| `host` | Host who conducted the game |
| `startedAt` | Game start timestamp |
| `completedAt` | Game completion timestamp |
| `totalQuestions` | Number of questions in the game |
| `totalPlayers` | Number of players who participated (including departed players where `left: true`) |
| `players` | Final player results (never contains session tokens or private credentials) |
| `playerId` | Stable identifier of the player in that game |
| `nickname` | Player's nickname |
| `score` | Final score |
| `correctAnswers` | Number of correct answers |
| `wrongAnswers` | Number of incorrect answers |
| `unanswered` | Number of unanswered questions |
| `rank` | Final leaderboard rank |

### Rules

- Save results only after the game reaches `COMPLETED` (never persist abandoned/incomplete games).
- Generate a unique `gameId` at `game:start`, store it in Redis, and enforce idempotent persistence via a unique MongoDB index on `gameId` and an upsert operation so retries cannot create duplicates.
- Store final scores and competition rankings.
- Persist to MongoDB before cleaning up or shortening TTL on temporary Redis room data.
- If MongoDB persistence fails, preserve all completed Redis keys and track `gameId` in `quizpulse:games:unpersisted` for safe background retry with exponential backoff.
- After confirmed persistence, retain Redis room/result keys for a 15-minute grace period (`COMPLETED_ROOM_TTL_SECONDS=900`) so active hosts and players can refresh seamlessly before natural expiry.
- A completed game result must remain available to its owning host after Redis cleanup.
- The result must be associated with the host and quiz.
- Use stable player IDs rather than Socket.IO socket IDs.
- Do not store player passwords, session tokens, or permanent player accounts.

### Ranking rule

Players with equal scores receive the same rank.

Example:

| Player | Score | Rank |
|---|---:|---:|
| Player A | 300 | 1 |
| Player B | 200 | 2 |
| Player C | 200 | 2 |
| Player D | 100 | 4 |

Use competition ranking: after a tie, the next rank skips the occupied positions.

---

# 3. MongoDB Relationships

The relationships are:

```text
USER
  |
  | One host can create many quizzes
  |
  v
QUIZZES
  |
  | One quiz can be used in many game sessions
  |
  v
GAME RESULTS
  ^
  |
  | One host can conduct many game sessions
  |
USER
```

### Relationship details

- One user can create multiple quizzes.
- Every quiz belongs to one host.
- One quiz can be played in multiple game sessions.
- Every completed game belongs to one host.
- Every game result references one quiz.
- Every game result contains multiple player results.

Use MongoDB ObjectId references for relationships between permanent records.

---

# 4. MongoDB Indexes

Create indexes to improve common queries.

| Collection | Field | Index |
|---|---|---|
| Users | email | Unique |
| Quizzes | createdBy | Normal |
| GameResults | gameId | Unique |
| GameResults | host + completedAt | Compound |
| GameResults | quiz + completedAt | Compound |
| GameResults | roomCode | Normal |

Do not create unnecessary indexes.

---

# 5. Redis Architecture

Redis is responsible for temporary live-game information.

A room can have a maximum of 100 players.

Each active room should have an independent Redis data namespace.

### Room example

```text
Room Code: AB12CD

Host: Host ID

Players:
- Player A
- Player B
- Player C

Status: WAITING
Current Question: 0
```

Redis must support fast operations for:

- Creating rooms.
- Joining players.
- Removing or disconnecting players.
- Starting games.
- Updating question progress.
- Recording answers.
- Updating scores.
- Generating leaderboards.
- Reconnecting players.

---

# 6. Redis Key Design

Use a consistent naming convention.

Prefix all application keys with `quizpulse:`.

For example, room `AB12CD` uses the following keys.

| Redis Key | Purpose |
|---|---|
| `quizpulse:room:AB12CD` | Main room information (Hash: `roomCode`, `hostId`, `quizId`, `quizTitle`, `totalQuestions`, `status`, `currentQuestion`, `createdAt`, `updatedAt`) |
| `quizpulse:room:AB12CD:players` | Players in the room (Hash: `playerId` → JSON `{ playerId, nickname, nicknameKey, connected, activeSocketId, joinedAt }`) |
| `quizpulse:room:AB12CD:nicknames` | Normalized lowercase nicknames currently reserved in the room (Set) |
| `quizpulse:room:AB12CD:questions` | Immutable JSON array snapshot of quiz questions created at `game:start` (Phase 4) |
| `quizpulse:room:AB12CD:answers` | Current-question answers (Hash: `playerId` → option index string `"0"`–`"3"`; retained through `QUESTION_REVEAL`, cleared only when advancing to the next question) |
| `quizpulse:room:AB12CD:scores` | Total player scores (Sorted Set: `playerId` → score; updated atomically at question closure only) |
| `quizpulse:room:AB12CD:stats` | Cumulative per-player stats (Hash: `playerId` → JSON `{ correct, wrong, unanswered }`; includes departed players so `correct + wrong + unanswered === totalQuestions`) |
| `quizpulse:room:AB12CD:sessions` | Player session SHA-256 token hashes (Hash: `playerId` → hex digest; raw tokens are never stored in Redis) |
| `quizpulse:player:{playerId}:session` | Player-to-room session lookup JSON (`{ roomCode, playerId }`, TTL `PLAYER_SESSION_TTL_SECONDS`) |
| `quizpulse:roomcode:{roomCode}` | Atomic `SET NX EX` room-code reservation token (TTL always refreshed alongside the room TTL) |
| `quizpulse:quiz:{quizId}:rooms` | Set of active room codes created from a quiz (allows multiple rooms per quiz; removed on `CLOSED` or `COMPLETED` and lazily pruned in `isQuizInActiveGame`) |
| `quizpulse:rooms:active` | Global Set of room codes currently in `QUESTION_ACTIVE` for backend startup / Redis-ready timer recovery (Phase 4) |
| `quizpulse:games:unpersisted` | Global Sorted Set of `gameId` values awaiting confirmed MongoDB `GameResult` persistence; score is `nextRetryAt` Unix epoch ms for exponential backoff (Phase 5) |
| `quizpulse:game:{gameId}:result` | Immutable completed-game result snapshot Hash (`gameId`, `roomCode`, `hostId`, `quizId`, `quizTitle`, `startedAt`, `completedAt`, `totalQuestions`, `totalPlayers`, `playersJson`, `playerIdsJson`, `persisted`, `resultId`, `attempts`, `lastError`) so retries remain safe even if a room code is later reused (Phase 5) |

**Phase 4 / Phase 5 Timestamp & Retention Notes:**
- Gameplay timestamps (`startedAt`, `questionStartedAt`, `questionEndsAt`, `questionClosedAt`, `completedAt`) are stored as Unix epoch milliseconds for unambiguous numeric deadline comparisons inside Lua scripts and drift-free client countdowns.
- Room statuses: `WAITING` → `QUESTION_ACTIVE` → `QUESTION_REVEAL` → (`QUESTION_ACTIVE` …) → `COMPLETED` (and `CLOSED` from `WAITING` only).
- `gameId` (Phase 5): generated at `game:start`, stored in the room Hash, frozen with `quizTitle` snapshot, and used as the unique idempotency key for MongoDB `GameResult` upserts.
- On `COMPLETED`, the room code is removed from `quizpulse:rooms:active` and `quizpulse:quiz:{quizId}:rooms` (unblocking quiz deletion), the immutable snapshot is saved to `quizpulse:game:{gameId}:result`, and `gameId` is added to `quizpulse:games:unpersisted`.
- **Emit immediately & persistence before cleanup (Phase 5):** Emit `game:completed` (`persisted: false`, `resultId: null`) immediately without waiting for MongoDB, then attempt the idempotent MongoDB `GameResult` upsert with a bounded timeout.
  - On success: remove `gameId` from `quizpulse:games:unpersisted`, mark snapshot `persisted: "1"` with `resultId`, apply a 15-minute post-persistence grace TTL (`COMPLETED_ROOM_TTL_SECONDS=900`) to **every** completed-game key (snapshot, room, players, nicknames, questions, answers, scores, stats, sessions, `roomcode`, and each player session lookup key when owned by that `gameId`/`roomCode`), and emit `game:result-persisted`.
  - On failure: leave `gameId` in `quizpulse:games:unpersisted` with exponential backoff, preserve full Redis TTL/data so clients can still restore results via `room:rejoin` / `game:reconnect` while background recovery retries safely.

Use Redis hashes, sets, and sorted sets where appropriate.

### Suggested Redis data structures

**1. Room information — Hash**

```text
quizpulse:room:AB12CD

hostId          = host_123
quizId          = quiz_456
status          = WAITING
currentQuestion = -1
totalQuestions  = 10
startedAt       = ""
```

**2. Players — Hash**

```text
quizpulse:room:AB12CD:players

player_1 = {"nickname":"Aditya","connected":true}
player_2 = {"nickname":"Rahul","connected":true}
player_3 = {"nickname":"Amit","connected":false}
```

**3. Answers — Hash**

```text
quizpulse:room:AB12CD:answers

player_1 = 2
player_2 = 1
```

Answers must be scoped to the current question. The implementation must reset or replace the answer data when moving to the next question, without losing earlier information needed for game processing.

**4. Scores — Sorted Set**

```text
quizpulse:room:AB12CD:scores

Player A = 300
Player B = 200
Player C = 100
```

The sorted set score represents the player's total game points.

**5. Sessions — Hash**

```text
quizpulse:room:AB12CD:sessions

player_1 = session_token_data
player_2 = session_token_data
```

Store only the necessary session information and protect session tokens appropriately.

The exact serialization and key layout may be refined during implementation, but the responsibilities must remain consistent.

---

# 7. Player Identity and Reconnection

Socket.IO's `socket.id` is temporary and can change after reconnection.

Therefore, it must never be the permanent identity of a player.

### Player identity

When a player joins:

1. Backend generates a unique `playerId`.
2. Backend generates a secure random session token.
3. Backend associates the player with the room.
4. The client retains the session token for reconnection.
5. Backend stores the session information in Redis.

### Reconnection flow

```text
Player disconnects
       |
       v
Socket disconnect detected
       |
       v
Player marked disconnected in Redis
       |
       v
Player reconnects with session token
       |
       v
Backend validates token
       |
       v
Restore player identity and room
       |
       v
Send current game state
```

### Rules

- Do not create a new player when a valid returning session exists.
- Do not reset player scores after reconnection.
- Do not allow one session token to join a different room.
- Do not rely on the client-provided player ID alone for authentication.
- Expired or invalid sessions must be rejected.
- Reconnected players must receive the current question and relevant game state.
- Handle duplicate connections for the same player safely.

Session tokens should be high-entropy random values. Avoid storing raw reusable credentials in Redis when a secure hash or equivalent validation approach is practical.

---

# 8. Timer and Game State Management

The backend controls all official game timing.

Redis should store sufficient information to determine the current question's timing.

For example:

```text
quizpulse:room:AB12CD

status          = QUESTION_ACTIVE
currentQuestion = 2
questionStartedAt = timestamp
questionEndsAt    = timestamp
```

### Timer rules

1. The server determines the question start time.
2. The server determines the question end time.
3. Clients display the remaining time based on server updates.
4. The server rejects answers received after the deadline.
5. A client timer reaching zero does not automatically complete a question.
6. The backend is responsible for transitioning the game to the next valid state.

Do not rely only on a JavaScript `setTimeout` callback as the source of truth.

Persist the deadline so that the backend can recover the active question's timing after a process restart, subject to the chosen recovery policy.

---

# 9. Answer Storage and Scoring

When a player submits an answer:

1. Validate the player's room session.
2. Validate the current game state.
3. Validate the question identifier.
4. Check that the deadline has not passed.
5. Check that the player has not already answered.
6. Compare the submitted option with the correct answer on the server.
7. Record the answer.
8. Update the player's score if correct.

### Scoring rules

| Answer | Points |
|---|---:|
| Correct | 100 |
| Incorrect | 0 |
| Unanswered | 0 |

No speed bonus is used.

### Important rules

- The server determines correctness.
- The client must never submit a score.
- A player can submit only one accepted answer per question.
- Duplicate submissions must not increase scores.
- Late answers must be rejected.
- Unanswered players receive zero points.

Use atomic Redis operations or another concurrency-safe approach to ensure two simultaneous answer submissions cannot both be accepted.

---

# 10. Redis Expiration and Cleanup

Redis data must not remain indefinitely.

### Suggested lifecycle

| Room status | Data handling |
|---|---|
| WAITING | Keep room data while room is active (expires via `ROOM_TTL_SECONDS` if abandoned) |
| QUESTION_ACTIVE | Preserve all required game state (expires via TTL if abandoned; never persisted) |
| QUESTION_REVEAL | Preserve all required game state (expires via TTL if abandoned; never persisted) |
| COMPLETED (unpersisted) | Keep full Redis data and track `gameId` in `quizpulse:games:unpersisted` with exponential backoff; retry MongoDB upsert safely |
| COMPLETED (persisted) | Remove `gameId` from `quizpulse:games:unpersisted`; retain all completed-game Redis keys (including `roomcode` and player session lookups) for `COMPLETED_ROOM_TTL_SECONDS` (15 minutes) grace period before natural expiry |
| ABANDONED | Clean up via Redis TTL expiry and lazily prune stale references from `quizpulse:rooms:active` and `quizpulse:quiz:{quizId}:rooms`; never create a `GameResult` |

### Expiration rules

- Use configurable TTL values (`ROOM_TTL_SECONDS`, `PLAYER_SESSION_TTL_SECONDS`, `COMPLETED_ROOM_TTL_SECONDS`).
- Do not apply short expiration to an active game or an unpersisted completed game.
- A temporary host disconnect does not classify a room as abandoned.
- Refresh room expiration while the room remains active.
- Handle disconnected players without immediately deleting their sessions.
- After game completion, persist results successfully before removing or shortening TTL on Redis data.
- Make persistence and cleanup operations safe to retry (idempotent upsert by unique `gameId`).
- Ensure expired room codes become available again once TTL elapses.

The exact waiting-room and abandoned-room TTL values should be configurable through environment variables or application configuration.

---

# 11. Data Consistency and Reliability

The backend must handle the following situations:

### Duplicate answers

Prevent multiple accepted answers for the same player and question.

### Simultaneous answers

Ensure concurrent submissions cannot corrupt scores or answer records.

### Host disconnect

Do not automatically destroy the game when the host disconnects. Preserve room state and allow the host to reconnect using valid host authentication.

### Player disconnect

Preserve the player's score and session during the configured reconnection window.

### Backend restart

Redis data may survive a backend restart if Redis persistence and deployment configuration support it. The backend must be able to identify and recover valid active games or safely mark unrecoverable games as abandoned.

Do not claim that Redis alone guarantees recovery. Define and test the recovery policy.

### Result persistence failure

Do not delete active game data if the final result has not been safely persisted. Make result persistence idempotent so retries do not create duplicate result documents.

---

# 12. Security Rules

1. Never expose correct answers during an active question.
2. Never trust scores sent by clients.
3. Validate all user input.
4. Verify host ownership before quiz modification or room control.
5. Validate player session tokens.
6. Do not expose another player's session credentials.
7. Restrict access to room information based on role.
8. Prevent players from submitting answers to other rooms.
9. Protect Redis and MongoDB credentials using environment variables.
10. Use secure random room codes and player session tokens.
11. Apply rate limits to room joining and sensitive operations.
12. Avoid logging passwords, JWTs, or player session tokens.

---

# 13. Environment Variables

Suggested backend environment variables:

```env
PORT=5000

MONGO_URI=

JWT_SECRET=
JWT_EXPIRES_IN=

REDIS_URL=

CLIENT_URL=

ROOM_TTL_SECONDS=
PLAYER_SESSION_TTL_SECONDS=
```

Do not hardcode credentials in source files.

The coding agent must create an `.env.example` file containing placeholder values, never real secrets.

---

# 14. Implementation Guidelines

The coding agent must:

1. Implement MongoDB models using Mongoose.
2. Add the indexes described in this document.
3. Implement Redis connection management using ioredis.
4. Keep Redis operations inside appropriate service modules.
5. Use consistent Redis key naming.
6. Validate data before writing to either database.
7. Keep permanent and temporary data responsibilities separate.
8. Implement safe answer submission and score updates.
9. Implement reconnection using stable player identities.
10. Implement result persistence before Redis cleanup.
11. Make result persistence and cleanup safe to retry.
12. Add tests for duplicate submissions, concurrent answers, reconnection, and cleanup.
13. Keep schemas and this document synchronized when approved changes are made.

Do not introduce additional MongoDB collections or Redis infrastructure without a clear requirement.

---

# 15. Final Design Summary

| Requirement | Design |
|---|---|
| Host accounts | MongoDB Users |
| Quiz storage | MongoDB Quizzes |
| Completed game history | MongoDB GameResults |
| Active rooms | Redis |
| Active players | Redis |
| Player sessions | Redis |
| Current answers | Redis |
| Temporary scores | Redis Sorted Sets |
| Leaderboard | Redis Sorted Sets |
| Official timer | Backend-controlled deadline |
| Player identity | Stable player ID |
| Reconnection | Session token |
| Maximum players per room | 100 |
| Maximum quiz questions | No fixed limit |
| Result persistence | MongoDB before cleanup |

---

**End of Document 03**
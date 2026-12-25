# QuizPulse — API and Socket Contracts

**Document:** 04_API_AND_SOCKET_CONTRACTS.md  
**Version:** 1.0  
**Status:** Initial API Design  
**Project:** QuizPulse

---

# 1. API Architecture

QuizPulse uses two communication systems:

1. REST API using Express.js.
2. Real-time communication using Socket.IO.

### Base URL

Development:

```text
http://localhost:5000/api
```

Production:

```text
https://your-backend-domain.com/api
```

All REST API responses must follow a consistent structure.

### Successful response

```json
{
  "success": true,
  "message": "Operation completed successfully",
  "data": {}
}
```

### Error response

```json
{
  "success": false,
  "message": "Something went wrong",
  "error": {
    "code": "ERROR_CODE"
  }
}
```

Use appropriate HTTP status codes.

Common status codes:

| Status | Meaning |
|---|---|
| 200 | Successful request |
| 201 | Resource created |
| 400 | Invalid request |
| 401 | Unauthorized |
| 403 | Forbidden |
| 404 | Resource not found |
| 409 | Conflict |
| 429 | Too many requests |
| 500 | Internal server error |

---

# 2. Authentication APIs

Host authentication is required for managing quizzes and hosting games.

Players do not need permanent accounts.

### Auth Cookie Contract (`quizpulse_token`)

- Cookie name: `quizpulse_token`
- Flags: `httpOnly: true`, `path: "/"`, `maxAge` derived from `JWT_EXPIRES_IN`
- Development (`NODE_ENV !== "production"`): `secure: false`, `sameSite: "lax"`
- Production (`NODE_ENV === "production"`): `secure: true`, `sameSite: "none"`
- Logout clears the cookie using matching `httpOnly`, `path`, `secure`, and `sameSite` options.
- CORS on Express and Socket.IO uses `CLIENT_URL` with `credentials: true`.

### Auth Validation & Error Rules

- `name`: string, trimmed, 2–50 characters.
- `email`: string, trimmed and lowercased, valid email format, unique in MongoDB.
- `password`: string, minimum 8 characters, maximum 72 UTF-8 bytes; hashed with bcrypt (10 salt rounds).
- Duplicate email registration: `409 Conflict` with error code `EMAIL_ALREADY_EXISTS`.
- Login failures (unknown email or wrong password): generic `401 Unauthorized` with message `"Invalid email or password"`.
- Never expose password hashes or log credentials/tokens.

### Health Check Endpoint

```http
GET /api/health
```

- MongoDB connected + Redis connected: HTTP `200`, `data.status: "ok"`.
- MongoDB connected + Redis unavailable: HTTP `503`, `data.status: "degraded"`.
- MongoDB unavailable: HTTP `503`, `data.status: "unavailable"`.
- Reports live connection states (`data.services.mongodb`, `data.services.redis`) without exposing connection strings.

## 2.1 Register Host

**Endpoint:**

```http
POST /api/auth/register
```

**Request body:**

```json
{
  "name": "Aditya",
  "email": "aditya@example.com",
  "password": "StrongPassword123"
}
```

**Successful response:**

```json
{
  "success": true,
  "message": "Registration successful",
  "data": {
    "user": {
      "id": "user_123",
      "name": "Aditya",
      "email": "aditya@example.com"
    }
  }
}
```

Requirements:

- Validate all required fields.
- Validate email format.
- Hash the password using bcrypt.
- Reject duplicate email addresses.
- Never return the password hash.
- Issue authentication credentials using the chosen secure cookie strategy.

## 2.2 Login Host

**Endpoint:**

```http
POST /api/auth/login
```

**Request body:**

```json
{
  "email": "aditya@example.com",
  "password": "StrongPassword123"
}
```

**Successful response:**

```json
{
  "success": true,
  "message": "Login successful",
  "data": {
    "user": {
      "id": "user_123",
      "name": "Aditya",
      "email": "aditya@example.com"
    }
  }
}
```

Requirements:

- Verify credentials.
- Issue a signed JWT using a secure HTTP-only cookie.
- Configure cookie security appropriately for development and production.
- Do not expose JWT secrets or unnecessary authentication details.

## 2.3 Get Current Host

**Endpoint:**

```http
GET /api/auth/me
```

Authentication: Required.

Returns the currently authenticated host.

## 2.4 Logout Host

**Endpoint:**

```http
POST /api/auth/logout
```

Authentication: Required.

Requirements:

- Clear the authentication cookie.
- Use cookie settings consistent with login.
- Return a successful logout response.

---

# 3. Quiz APIs

All quiz management endpoints require host authentication.

### Quiz Validation & Ownership Rules (Confirmed Decision)

- **Draft vs. playable quizzes:** `POST /api/quizzes` and `PUT /api/quizzes/:quizId` allow an empty `questions` array (`[]`, or omitted defaulting to `[]`). A quiz must contain at least one valid question before it can be used to create a room in Phase 3.
- **No fixed maximum question count:** Practical technical protection uses field-level bounds plus the existing `1mb` Express JSON body limit.
- **Authoritative backend validation:**
  - `title`: required, trimmed, 1–120 characters.
  - `description`: optional, trimmed, 0–500 characters; defaults to `""`. On full-replacement `PUT`, omitting `description` clears it to `""`.
  - `questionText`: required, trimmed, 1–500 characters.
  - `options`: exactly 4 non-empty trimmed strings, each 1–200 characters; duplicate options are rejected case-insensitively after trimming.
  - `correctOptionIndex`: integer between `0` and `3`.
  - `timeLimit`: integer between `5` and `120` seconds; defaults to `20` when omitted.
- **Ownership & missing resource responses:**
  - Malformed MongoDB ObjectIds return `400 Bad Request` with error code `INVALID_QUIZ_ID` on `GET`, `PUT`, and `DELETE`.
  - Queries filter strictly by `{ _id: quizId, createdBy: hostId }`.
  - Both nonexistent quizzes and quizzes owned by another host return `404 Not Found` with error code `QUIZ_NOT_FOUND` (never `403 FORBIDDEN`, so quiz existence is never leaked).
  - On `DELETE`, ownership is verified before calling the `isQuizInActiveGame(quizId)` boundary so active-game status (`409 QUIZ_IN_ACTIVE_GAME`) is never leaked to other hosts.

## 3.1 Create Quiz

**Endpoint:**

```http
POST /api/quizzes
```

**Request body:**

```json
{
  "title": "JavaScript Basics",
  "description": "A beginner JavaScript quiz",
  "questions": [
    {
      "questionText": "Which language runs in a browser?",
      "options": [
        "Python",
        "Java",
        "JavaScript",
        "C++"
      ],
      "correctOptionIndex": 2,
      "timeLimit": 20
    }
  ]
}
```

**Successful response (`201 Created`):**

```json
{
  "success": true,
  "message": "Quiz created successfully",
  "data": {
    "quiz": {
      "id": "quiz_123",
      "title": "JavaScript Basics",
      "description": "A beginner JavaScript quiz",
      "questionCount": 1,
      "questions": [
        {
          "id": "question_1",
          "questionText": "Which language runs in a browser?",
          "options": ["Python", "Java", "JavaScript", "C++"],
          "correctOptionIndex": 2,
          "timeLimit": 20
        }
      ],
      "createdAt": "2026-12-25T12:00:00.000Z",
      "updatedAt": "2026-12-25T12:00:00.000Z"
    }
  }
}
```

Requirements:

- Validate quiz title, description, and question data per the rules above.
- Allow saving draft quizzes with zero questions (`questions: []`).
- Set `createdBy` from the authenticated host, never from client input.

## 3.2 Get All Host Quizzes

**Endpoint:**

```http
GET /api/quizzes
```

Returns lightweight quiz summaries owned by the authenticated host, sorted by `updatedAt` descending (without `questions[]`):

```json
{
  "success": true,
  "message": "Quizzes retrieved successfully",
  "data": {
    "quizzes": [
      {
        "id": "quiz_123",
        "title": "JavaScript Basics",
        "description": "A beginner JavaScript quiz",
        "questionCount": 1,
        "createdAt": "2026-12-25T12:00:00.000Z",
        "updatedAt": "2026-12-25T12:00:00.000Z"
      }
    ]
  }
}
```

## 3.3 Get Quiz by ID

**Endpoint:**

```http
GET /api/quizzes/:quizId
```

Returns the complete quiz detail (including `questions[]` and `correctOptionIndex`) owned by the authenticated host.

- Malformed `:quizId`: `400 INVALID_QUIZ_ID`.
- Missing quiz or quiz owned by another host: `404 QUIZ_NOT_FOUND`.
- Phase 4 player-facing events must use a separate payload that never exposes `correctOptionIndex` before reveal.

## 3.4 Update Quiz

**Endpoint:**

```http
PUT /api/quizzes/:quizId
```

Performs an atomic full document replacement of `title`, `description`, and `questions[]`.

Requirements:

- Verify `:quizId` format (`400 INVALID_QUIZ_ID`) and ownership (`404 QUIZ_NOT_FOUND`).
- Validate the complete updated document; omitted `description` becomes `""` and omitted `questions` becomes `[]`.
- Allow saving zero questions (draft state).
- Return `200 OK` with `{ quiz }` containing the full updated quiz detail.

## 3.5 Delete Quiz

**Endpoint:**

```http
DELETE /api/quizzes/:quizId
```

Requirements:

- Verify `:quizId` format (`400 INVALID_QUIZ_ID`) and ownership (`404 QUIZ_NOT_FOUND`) first.
- Check `isQuizInActiveGame(quizId)` (returns `false` in Phase 2; connected to Redis active room/game state in Phase 3) and reject with `409 QUIZ_IN_ACTIVE_GAME` if active.
- Atomically delete the quiz with the ownership filter and return `200 OK` with `{ quiz: { id } }`.

---

# 4. Game Result APIs

These endpoints provide access to completed game history.

### Phase 5 Confirmed Result Access & Authorization Rules

- **Strictly host-only REST endpoints:** Both `GET /api/results` and `GET /api/results/:resultId` require host authentication via the `quizpulse_token` HTTP-only JWT cookie.
- **No player accounts, signed result tokens, or public result URLs:** Players never access `/api/results` and are not issued separate result tokens.
- **Ownership & missing resource responses:**
  - Malformed MongoDB ObjectIds return `400 Bad Request` with error code `INVALID_RESULT_ID`.
  - Queries filter strictly by `{ _id: resultId, host: hostId }` (and `{ host: hostId }` for listings).
  - Both nonexistent results and results owned by another host return `404 Not Found` with error code `RESULT_NOT_FOUND` (never `403 FORBIDDEN`, so result existence is never leaked).
- **Privacy:** Never expose private player session tokens, token hashes, or sensitive player data in `/api/results` responses.
- **Player result access:** Players view and refresh completed results exclusively through their existing Redis-backed `game:reconnect` session (server validates the session token and derives player identity server-side — never trusting client-supplied `playerId`).
  - Access remains available during the **15-minute Redis grace period** (`COMPLETED_ROOM_TTL_SECONDS=900`) after confirmed MongoDB persistence.
  - While MongoDB persistence is pending/retrying, Redis data is retained so players can continue restoring results.
  - After the session/grace TTL expires, `game:reconnect` rejects with `INVALID_SESSION` / `ROOM_NOT_FOUND` and the UI displays a clear session-expired state.

## 4.1 Get Host Game History

**Endpoint:**

```http
GET /api/results?page=1&limit=20
```

Authentication: Required (host JWT cookie).

Query parameters:
- `page`: optional positive integer (default `1`).
- `limit`: optional positive integer (default `20`, max `100`).

Returns paginated lightweight completed game summaries conducted by the authenticated host, sorted by `completedAt` descending (omits `players[]`):

- `results[]`: `id`, `gameId`, `roomCode`, `quizId`, `quizTitle`, `startedAt`, `completedAt`, `totalQuestions`, `totalPlayers`
- `pagination`: `page`, `limit`, `total`, `totalPages`, `hasNextPage`, `hasPrevPage`

## 4.2 Get Result by ID

**Endpoint:**

```http
GET /api/results/:resultId
```

Authentication: Required (host JWT cookie).

Returns:

- `id` and unique `gameId`
- Quiz reference (`quizId`) and `quizTitle` snapshot
- `roomCode`
- `startedAt` and `completedAt`
- `totalQuestions` and `totalPlayers`
- Final `players[]` with `playerId`, `nickname`, `score`, `correctAnswers`, `wrongAnswers`, `unanswered`, and competition `rank` (no session tokens or credentials)

The backend filters strictly by `{ _id: resultId, host: hostId }` and returns `404 RESULT_NOT_FOUND` for missing or other hosts' results.

---

# 5. Socket.IO Architecture

Socket.IO is responsible for live multiplayer functionality.

### Connection URL

Development:

```text
http://localhost:5000
```

Production:

```text
https://your-backend-domain.com
```

### Connection authentication

The host must authenticate using their host JWT.

Players must authenticate using their player session token when reconnecting.

A new player may initially connect without a session token, but must obtain a valid session through the room-join process.

Do not treat a successful Socket.IO connection as proof that a player has joined a room.

### Socket connection rules

- Validate host credentials before allowing host-only actions.
- Validate player session credentials when reconnecting.
- Associate authenticated identities with `socket.data`.
- Never use `socket.id` as a permanent player identity.
- Validate every incoming event.
- Use server-side room membership.
- Reject unauthorized event requests.

---

# 6. Socket Event Naming Convention

Use consistent event names.

### Client to Server

Events sent from frontend to backend:

```text
room:create
room:rejoin
room:close
room:join
room:leave
game:start
game:next-question
game:submit-answer
game:reconnect
```

### Server to Client

Events sent from backend to frontend:

```text
room:created
room:joined
room:closed
room:player-joined
room:player-left
room:updated

game:started
game:question
game:timer
game:answer-submitted
game:answer-result
game:leaderboard
game:answer-reveal
game:completed
game:result-persisted

player:reconnected

error
```

Use acknowledgements for operations where the client needs an immediate success or failure response.

Broadcast events should be used for updates that multiple clients need to receive.

---

# 7. Room Events

### Phase 3 Confirmed Room & Lobby Rules

- **Host Socket.IO authentication:** Handshake middleware parses and verifies the `quizpulse_token` HTTP-only cookie into `socket.data.host`. Anonymous player sockets may connect without a cookie; host-only events independently verify `socket.data.host` and room ownership.
- **Room code format:** 6 uppercase characters from `ABCDEFGHJKLMNPQRSTUVWXYZ23456789` generated via `crypto.randomInt`. Incoming codes are trimmed and uppercased. Reserved atomically using Redis `SET NX EX` with unique reservation tokens and atomic compare-and-delete rollback on failure (up to 10 collision retries). Reservation TTL is refreshed whenever the room TTL is refreshed.
- **Multiple rooms per quiz:** Allowed. Active room codes are tracked in `quizpulse:quiz:<quizId>:rooms`. `WAITING` and all in-progress states block quiz deletion with `409 QUIZ_IN_ACTIVE_GAME`; `CLOSED`, `COMPLETED`, and expired rooms do not. If Redis is unavailable, `DELETE /api/quizzes/:quizId` fails safely with `503 REDIS_UNAVAILABLE`.
- **Nickname policy:** Trimmed and consecutive internal whitespace collapsed; length 2–20 characters (`[...nickname].length`); allows Unicode letters, combining marks, and numbers (`\p{L}\p{M}\p{N}`), spaces, `-`, `_`, `.`, and `'`; rejects control characters (`\p{Cc}`), `<`, and `>`. Case-insensitive uniqueness per room enforced atomically in Redis (`NICKNAME_TAKEN`).
- **Host lobby restoration (`room:rejoin`):** Host-only event (separate from player `game:reconnect`). Verifies room ownership, joins `room:<roomCode>`, refreshes TTLs, and returns the current lobby state.
- **Closing a waiting room (`room:close`):** Host-only event valid only when `status === "WAITING"`. Atomically verifies ownership and `WAITING` status, flips status to `CLOSED` (immediately rejecting new joins), emits `room:closed` to connected room sockets, cleans up all Redis room/player/session/nickname/lookup keys, removes the code from `quizpulse:quiz:<quizId>:rooms`, and detaches sockets.
- **Duplicate sockets on reconnect:** `activeSocketId` is stored in Redis. Successful `game:reconnect` atomically swaps `activeSocketId` and disconnects the previous socket. `disconnect` marks a player offline only when the disconnecting socket ID still matches `activeSocketId`.
- **Voluntary leave vs. disconnect:** `room:leave` permanently removes the player, frees their slot and nickname, and invalidates their session token immediately. Unexpected `disconnect` retains the player, slot, nickname, and session token with `connected: false`.
- **Socket.IO rate limits (in-memory sliding window, configurable via env):**
  - `room:create`: 20 / 15 min / host ID
  - `room:join`: 5 / 10 sec / socket **and** 150 / min / server-derived IP (new-player joins only)
  - `game:reconnect`: 20 / min / socket
  - `room:rejoin`: 20 / min / socket
  - Returns `RATE_LIMITED` in acknowledgements.
- **Phase 3 host start button boundary:** Visible in the host lobby, disabled when `playerCount === 0`, shows a Phase 4 availability notice when players are present (`game:start` is deferred to Phase 4).

## 7.1 Create Room

**Client event:**

```text
room:create
```

**Permission:** Authenticated host.

**Payload:**

```json
{
  "quizId": "quiz_123"
}
```

**Server responsibilities:**

1. Validate host authentication.
2. Verify that the quiz exists.
3. Verify quiz ownership.
4. Verify that the quiz contains at least one question.
5. Generate a unique six-character alphanumeric room code.
6. Create room state in Redis.
7. Associate the host with the room.
8. Return the room information.

**Acknowledgement:**

```json
{
  "success": true,
  "data": {
    "roomCode": "AB12CD",
    "status": "WAITING",
    "playerCount": 0,
    "maxPlayers": 100
  }
}
```

A room code must be unique among active rooms.

## 7.2 Join Room

**Client event:**

```text
room:join
```

**Payload:**

```json
{
  "roomCode": "AB12CD",
  "nickname": "Aditya"
}
```

For a returning player, include the existing session token through the designated authentication mechanism.

**Server responsibilities:**

1. Validate the room code.
2. Check that the room exists.
3. Check that the room accepts new players.
4. Validate nickname.
5. Check the 100-player limit.
6. Generate a stable player ID for a new player.
7. Generate a secure player session token.
8. Store player information in Redis.
9. Join the Socket.IO room.
10. Notify the host and other players.

**Acknowledgement:**

```json
{
  "success": true,
  "data": {
    "playerId": "player_123",
    "sessionToken": "secure_session_token",
    "roomCode": "AB12CD",
    "nickname": "Aditya",
    "status": "WAITING"
  }
}
```

The session token must be delivered securely and must not be broadcast to other room members.

**Important:** A player session token is a credential. Avoid logging it or including it in room-wide events.

## 7.3 Player Joined Notification

**Server event:**

```text
room:player-joined
```

**Payload:**

```json
{
  "player": {
    "playerId": "player_123",
    "nickname": "Aditya",
    "connected": true
  },
  "playerCount": 5
}
```

Send this event to the host and other relevant room participants.

## 7.4 Room Updated

**Server event:**

```text
room:updated
```

**Payload:**

```json
{
  "roomCode": "AB12CD",
  "status": "WAITING",
  "players": [
    {
      "playerId": "player_123",
      "nickname": "Aditya",
      "connected": true
    }
  ],
  "playerCount": 1,
  "maxPlayers": 100
}
```

Never include session tokens or correct answers in this event.

## 7.5 Leave Room

**Client event:**

```text
room:leave
```

The server must verify the player's identity and room membership before processing the request.

A voluntary leave and an unexpected disconnect must be treated differently:

- Voluntary leave: remove the player from the active session according to game-state rules.
- Unexpected disconnect: mark the player disconnected and preserve their session for reconnection.

Do not immediately delete scores when a player disconnects.

---

# 8. Game Events

### Phase 4 Confirmed Gameplay Rules

- **Timestamps:** All gameplay timestamps (`startedAt`, `endsAt`, `serverNow`, `completedAt`) use numeric Unix epoch milliseconds.
- **Room statuses:** `WAITING` → `QUESTION_ACTIVE` → `QUESTION_REVEAL` → (`QUESTION_ACTIVE` …) → `COMPLETED`.
- **Player counts:** `totalPlayers` counts all participants (including departed players where `left: true`) for leaderboards, `answerStats`, and final results. `eligiblePlayers` counts only non-left participants (`left !== true`) for `game:answer-submitted` progress and early question closure.
- **Atomic closure & departed players:** `CLOSE_QUESTION_SCRIPT` independently recalculates `eligiblePlayers` and `answeredEligible` inside Lua. Questions close when the server deadline expires, when all eligible players answer, or immediately if `eligiblePlayers === 0`. Departed players' pre-leave answers are preserved; missed questions increment `unanswered` so `correct + wrong + unanswered === totalQuestions`.
- **Private feedback:** `game:answer-result` is emitted strictly to each player's own `activeSocketId`. `game:question` never includes `correctOptionIndex`. Other players' selected options are never exposed.
- **Progression (`game:next-question`):** Requires `{ roomCode, expectedQuestionIndex }`. Verified atomically against `status === "QUESTION_REVEAL"` and `currentQuestion`. Backend decides whether to advance (clearing only `answers`) or transition to `COMPLETED` (removing from `quizpulse:rooms:active` and `quizpulse:quiz:<quizId>:rooms`, preserving all Redis game data until TTL expiry).
- **Phase 4 / Phase 5 boundary:** Completed games are served from Redis until TTL expiry; MongoDB `GameResult` persistence and `/api/results` are deferred to Phase 5.
- **Rate limit:** `game:submit-answer` is limited to 10 requests / 10 sec / socket (configurable via env).

## 8.1 Start Game

**Client event:**

```text
game:start
```

**Permission:** Host only.

**Payload:**

```json
{
  "roomCode": "AB12CD"
}
```

**Server responsibilities:**

1. Verify the host identity.
2. Verify room ownership.
3. Verify room status is `WAITING`.
4. Verify at least one eligible player has joined.
5. Initialize game state.
6. Set the first question.
7. Set the server-controlled question deadline.
8. Broadcast the game-start event.
9. Broadcast the first question.

**Acknowledgement:**

```json
{
  "success": true,
  "message": "Game started"
}
```

## 8.2 Game Started

**Server event:**

```text
game:started
```

**Payload:**

```json
{
  "roomCode": "AB12CD",
  "status": "QUESTION_ACTIVE",
  "totalQuestions": 10,
  "currentQuestion": 0
}
```

## 8.3 Send Question

**Server event:**

```text
game:question
```

**Payload:**

```json
{
  "questionIndex": 0,
  "totalQuestions": 10,
  "questionText": "Which language runs in a browser?",
  "options": [
    "Python",
    "Java",
    "JavaScript",
    "C++"
  ],
  "timeLimit": 20,
  "endsAt": "2026-12-25T12:00:20.000Z"
}
```

Requirements:

- Broadcast the same question to all eligible players.
- Include the question index and total question count.
- Include the server-generated deadline.
- Never include the correct option index.
- Do not trust client-side timers.

The host receives the question information needed to control the session, but must not receive a privileged answer payload through a shared player event.

## 8.4 Timer Update

**Server event:**

```text
game:timer
```

**Payload:**

```json
{
  "questionIndex": 0,
  "remainingSeconds": 15,
  "endsAt": "2026-12-25T12:00:20.000Z"
}
```

The server may broadcast periodic timer updates.

The deadline remains authoritative. A client displaying zero does not determine whether an answer is valid.

## 8.5 Submit Answer

**Client event:**

```text
game:submit-answer
```

**Payload:**

```json
{
  "roomCode": "AB12CD",
  "questionIndex": 0,
  "selectedOptionIndex": 2
}
```

**Server responsibilities:**

1. Verify player identity and session.
2. Verify room membership.
3. Verify game status.
4. Verify question index.
5. Verify selected option index.
6. Check the official deadline.
7. Prevent duplicate submissions.
8. Compare the selected option with the correct answer.
9. Update score if correct.
10. Return acknowledgement.

**Acknowledgement:**

```json
{
  "success": true,
  "message": "Answer submitted successfully"
}
```

The backend must reject:

- Invalid player sessions.
- Invalid option indexes.
- Answers for another room.
- Answers for a different question.
- Duplicate answers.
- Late answers.
- Answers submitted when the game is not accepting answers.

The client must not receive the correct answer immediately upon submission.

## 8.6 Answer Submitted Notification

**Server event:**

```text
game:answer-submitted
```

**Payload:**

```json
{
  "playerId": "player_123",
  "answeredCount": 4,
  "totalPlayers": 10
}
```

This event may be used to update the host's answer progress.

Do not reveal selected answers to other players.

## 8.7 Answer Reveal

**Server event:**

```text
game:answer-reveal
```

**Payload:**

```json
{
  "questionIndex": 0,
  "correctOptionIndex": 2,
  "correctAnswer": "JavaScript",
  "answerStats": {
    "correct": 7,
    "incorrect": 2,
    "unanswered": 1
  }
}
```

This event is sent only after answer acceptance has closed for the question.

## 8.8 Leaderboard

**Server event:**

```text
game:leaderboard
```

**Payload:**

```json
{
  "questionIndex": 0,
  "players": [
    {
      "playerId": "player_123",
      "nickname": "Aditya",
      "score": 100,
      "rank": 1
    },
    {
      "playerId": "player_456",
      "nickname": "Rahul",
      "score": 0,
      "rank": 2
    }
  ]
}
```

Requirements:

- Scores are calculated on the backend.
- The leaderboard is generated from authoritative server-side data.
- Players with equal scores receive equal ranks.
- Do not accept client-submitted leaderboard data.

---

# 9. Host Game Control Events

The host controls the game progression.

## 9.1 Next Question

**Client event:**

```text
game:next-question
```

**Permission:** Host only.

**Payload:**

```json
{
  "roomCode": "AB12CD"
}
```

**Server responsibilities:**

1. Verify host identity.
2. Verify room ownership.
3. Verify current game state.
4. Ensure the current question has finished.
5. Advance to the next question.
6. Set the new question deadline.
7. Broadcast the new question.

If no questions remain, complete the game instead.

The host cannot skip directly to an arbitrary question index.

---

# 10. Game Completion

## 10.1 Game Completed

**Server event:**

```text
game:completed
```

**Payload:**

```json
{
  "gameId": "unique-game-session-id",
  "roomCode": "AB12CD",
  "quizTitle": "JavaScript Basics",
  "totalQuestions": 10,
  "totalPlayers": 5,
  "startedAt": 1766664000000,
  "completedAt": 1766664300000,
  "persisted": true,
  "resultId": "result_123",
  "leaderboard": [
    {
      "playerId": "player_123",
      "nickname": "Aditya",
      "score": 800,
      "correctAnswers": 8,
      "wrongAnswers": 1,
      "unanswered": 1,
      "rank": 1
    }
  ]
}
```

### Phase 5 Confirmed Completion, Persistence & Cleanup Flow

1. Stop accepting answers and transition room status atomically to `COMPLETED` in Redis (removing from `quizpulse:rooms:active` and `quizpulse:quiz:{quizId}:rooms`).
2. Construct the final immutable result snapshot (including `gameId` generated at `game:start` and `quizTitle` snapshot), store it at `quizpulse:game:{gameId}:result`, and register `gameId` in the `quizpulse:games:unpersisted` sorted set.
3. **Immediately emit `game:completed`** (with `gameId`, `persisted: false`, `resultId: null`, and final `leaderboard`) and acknowledge `game:next-question` **without waiting for MongoDB**.
4. Immediately kick off an idempotent MongoDB upsert keyed on the unique `gameId` index with a bounded timeout (`RESULT_PERSIST_TIMEOUT_MS`).
5. **If persistence succeeds:**
   - Remove `gameId` from `quizpulse:games:unpersisted` and mark `quizpulse:game:{gameId}:result` persisted with `resultId`.
   - Set a **15-minute Redis grace TTL** (`COMPLETED_ROOM_TTL_SECONDS=900`) on **every** completed-game Redis key (snapshot, room, players, nicknames, questions, answers, scores, stats, sessions, `roomcode` reservation, and each player session lookup key when still referencing that game/room).
   - Emit `game:result-persisted` (`{ gameId, roomCode, resultId, persisted: true }`) to the room.
6. **If persistence fails (e.g., MongoDB unavailable or timeout):**
   - Do **not** delete completed Redis data or shorten its TTL.
   - Keep `gameId` in `quizpulse:games:unpersisted` with exponential backoff so clients can still view/restore results via `room:rejoin` and `game:reconnect`.
   - Background persistence recovery periodically sweeps due `gameId` entries using the same idempotent upsert; once saved, it applies the 15-minute grace TTL and emits `game:result-persisted`.

## 10.2 Result Persisted Notification

**Server event:**

```text
game:result-persisted
```

**Payload:**

```json
{
  "gameId": "unique-game-session-id",
  "roomCode": "AB12CD",
  "resultId": "result_123",
  "persisted": true
}
```

Emitted to the room once MongoDB persistence succeeds after `game:completed` has already been emitted as pending.

---

# 11. Reconnection Events

## 11.1 Reconnect

**Client event:**

```text
game:reconnect
```

A returning player must provide their valid player session credential through the agreed authentication mechanism. The server validates the session token against Redis and derives player identity server-side (never trusting client-supplied `playerId`).

**Server responsibilities:**

1. Validate the session token.
2. Find the associated player and room.
3. Verify the session is not expired.
4. Restore the player's Socket.IO room membership.
5. Mark the player as connected.
6. Retrieve current game state (including completed final results during the 15-minute post-persistence grace period or while persistence is pending).
7. Send the appropriate current state to that player.

If the player's session or the completed room's grace period has expired, reject with `INVALID_SESSION` / `ROOM_NOT_FOUND` so the UI can show a clear expired-session state.

## 11.2 Player Reconnected

**Server event:**

```text
player:reconnected
```

**Payload:**

```json
{
  "playerId": "player_123",
  "roomCode": "AB12CD",
  "status": "QUESTION_ACTIVE",
  "currentQuestion": 2,
  "score": 200
}
```

The server must also provide the current question and its remaining deadline when the game is active.

A reconnecting player must not receive the correct answer before the answer-reveal phase.

---

# 12. Error Handling

Use a consistent Socket.IO error structure.

**Server event:**

```text
error
```

**Payload:**

```json
{
  "code": "ROOM_NOT_FOUND",
  "message": "The requested room does not exist"
}
```

Suggested error codes:

| Error code | Meaning |
|---|---|
| `UNAUTHORIZED` | Authentication required or invalid |
| `FORBIDDEN` | User lacks permission |
| `INVALID_PAYLOAD` | Invalid event data |
| `ROOM_NOT_FOUND` | Room does not exist |
| `ROOM_FULL` | Room has 100 players |
| `ROOM_NOT_JOINABLE` | Room no longer accepts players |
| `INVALID_NICKNAME` | Nickname is invalid |
| `NICKNAME_TAKEN` | Nickname is already taken in this room |
| `QUIZ_EMPTY` | Quiz has no questions and cannot create a room |
| `RATE_LIMITED` | Too many requests within the configured window |
| `REDIS_UNAVAILABLE` | Redis real-time state service is unavailable |
| `GAME_ALREADY_STARTED` | Game has already started |
| `GAME_NOT_STARTED` | Game has not started |
| `GAME_COMPLETED` | Game has ended |
| `INVALID_QUESTION` | Invalid question index |
| `INVALID_ANSWER` | Invalid answer option |
| `ALREADY_ANSWERED` | Answer already submitted |
| `ANSWER_EXPIRED` | Answer deadline passed |
| `INVALID_SESSION` | Player session invalid |
| `HOST_ONLY` | Host permission required |
| `INVALID_GAME_STATE` | Operation not allowed in current state |
| `INTERNAL_ERROR` | Unexpected server error |

For acknowledgement-based events, return an error in the acknowledgement response as well. Do not depend exclusively on a global error event for request-response handling.

---

# 13. Event Authorization Matrix

| Operation | Host | Player |
|---|---|---|
| Create room | Yes | No |
| Join room | No | Yes |
| View lobby | Yes | Yes |
| Start game | Yes | No |
| Receive questions | Yes | Yes |
| Submit answer | No | Yes |
| View answer reveal | Yes | Yes |
| View leaderboard | Yes | Yes |
| Advance question | Yes | No |
| View final results | Yes | Yes |
| Reconnect | Yes, using host auth | Yes, using player session |

The server must enforce permissions even if the frontend hides unauthorized buttons.

---

# 14. Socket Room Naming

Use a consistent Socket.IO room naming convention.

```text
room:AB12CD
```

Each active quiz room has a corresponding Socket.IO room.

The backend must verify the identity and room association before allowing an event to affect that room.

Do not let clients directly choose arbitrary Socket.IO room membership.

---

# 15. API and Socket Implementation Rules

The coding agent must follow these rules:

1. Use REST APIs for authentication, quiz CRUD, and completed game history.
2. Use Socket.IO for real-time room and gameplay operations.
3. Validate every REST request.
4. Validate every incoming Socket.IO event.
5. Use acknowledgements for operations requiring immediate confirmation.
6. Use broadcasts for shared real-time updates.
7. Never expose correct answers during active questions.
8. Never trust client-submitted scores or game status.
9. Verify host ownership for all host-only operations.
10. Use stable player IDs and session tokens.
11. Prevent duplicate answer submissions.
12. Use consistent response and error structures.
13. Keep event handlers small and delegate business logic to services.
14. Avoid duplicate implementations of the same business logic in REST and Socket.IO handlers.
15. Update this document when approved API or event contracts change.

---

# 16. Final Communication Summary

| Feature | Communication |
|---|---|
| Register | REST |
| Login | REST |
| Logout | REST |
| Get current host | REST |
| Create quiz | REST |
| Update quiz | REST |
| Delete quiz | REST |
| Fetch quizzes | REST |
| Fetch game history | REST |
| Create room | Socket.IO |
| Join room | Socket.IO |
| Lobby updates | Socket.IO |
| Start game | Socket.IO |
| Send questions | Socket.IO |
| Timer updates | Socket.IO |
| Submit answers | Socket.IO |
| Reveal answers | Socket.IO |
| Leaderboard | Socket.IO |
| Next question | Socket.IO |
| Game completion | Socket.IO |
| Reconnection | Socket.IO |

---

**End of Document 04**


# QuizPulse — Project Specification

**Project name:** QuizPulse  
**Project type:** Real-time multiplayer quiz platform  
**Category:** Interactive learning / online quiz platform  
**Document status:** Finalized baseline  
**Version:** 1.1

## 1. Project Overview

QuizPulse is a real-time multiplayer quiz platform inspired by Kahoot. It allows a host to create quizzes, start a live game session, and invite participants through a unique room code.

Players join using a nickname without creating permanent accounts. During a game, all connected players receive the same questions, submit answers within a server-controlled time limit, and see their scores and leaderboard updates.

The platform uses Socket.IO for real-time communication, Redis for temporary game state, and MongoDB for persistent application data.

## 2. Project Objectives

- Build a real-time multiplayer quiz experience.
- Allow hosts to create and manage quizzes.
- Allow anonymous players to join using a room code.
- Synchronize questions and timers across participants.
- Keep answer validation and score calculation on the server.
- Display live leaderboards and final results.
- Support player reconnection during an active game.
- Establish an architecture that can be extended for larger workloads.

## 3. Target Users

- College students and student communities.
- Teachers and educational institutions.
- Trainers and workshop organizers.
- Friends and groups hosting interactive quizzes.

## 4. User Roles

### 4.1 Host

A host is an authenticated user who manages quizzes and game sessions.

The host can:

- Register, log in, and log out.
- Create, view, update, and delete their own quizzes.
- Add and manage questions and answer options.
- Create a game room using an existing quiz.
- Share the room code with participants.
- View participants in the lobby.
- Start the game.
- Control game progression, including moving to the next question and ending the game.
- View the live leaderboard and final results.

### 4.2 Player

A player participates using a nickname and a temporary session identity.

The player can:

- Join a room using its code.
- Enter a nickname.
- Wait in the lobby.
- Receive questions in real time.
- Submit one answer per question before the deadline.
- View scores and leaderboard updates.
- Reconnect to an active game and restore their session.

Players do not need permanent accounts.

## 5. Functional Requirements

### 5.1 Host Authentication

- Hosts must be able to register and log in.
- Passwords must be securely hashed before storage.
- Authentication will use JWT-based authentication.
- Protected host routes must verify the authenticated user.
- Hosts must only manage quizzes they own.
- Logout must clear the client's authentication session appropriately.

### 5.2 Quiz Management

Hosts can create and manage quizzes.

A quiz contains:

- Title.
- Optional description.
- Multiple questions.
- Four answer options per question.
- Exactly one correct option per question.
- A time limit for each question.

There is **no fixed application-level maximum number of questions per quiz** in the initial specification.

The system must still validate quiz size and request payloads against practical technical limits. Those limits should be configurable rather than treated as a product-level question cap.

### 5.3 Room Management

- A host can create a room using one of their quizzes.
- Each room receives a unique six-character alphanumeric room code.
- Players join by entering the room code and a nickname.
- A room supports a maximum of **100 players**.
- The room has a lobby where the host can view joined participants.
- Only the host can start and control the game.
- A room must reject new participants once the game has started, unless a later product decision explicitly changes this behavior.
- Room codes must not collide with active rooms.

### 5.4 Game Lifecycle and Control

The host controls the game lifecycle.

1. Host logs in.
2. Host selects a quiz.
3. Host creates a room.
4. System generates a room code.
5. Players join using the code and nicknames.
6. Players wait in the lobby.
7. Host starts the game.
8. Server publishes the current question to all players.
9. Players submit answers before the server-side deadline.
10. Server validates answers and calculates scores.
11. Server broadcasts the leaderboard.
12. Host advances to the next question.
13. Steps 8–12 repeat until the quiz is complete.
14. Host ends the game, and final results are generated and persisted.

The host is responsible for starting the game and advancing it between questions. The server remains responsible for enforcing timers, answer deadlines, validation, and scoring.

### 5.5 Question Delivery and Answer Submission

- All players in an active room receive the same question.
- The server controls the question timer.
- Each player can submit only one answer per question.
- The server validates the submitted option.
- Answers received after the deadline must be rejected.
- The correct answer must not be exposed to players before the answer period ends.
- After the question ends, the server can reveal the correct answer and publish updated scores.

### 5.6 Scoring Rules

Initial scoring rules:

| Player response | Points |
|---|---:|
| Correct answer | 100 |
| Incorrect answer | 0 |
| No answer | 0 |

Additional rules:

- No speed-based bonus in the MVP.
- Scores are calculated exclusively by the backend.
- A player cannot receive points more than once for the same question.
- The leaderboard is ordered by total score.
- Players with equal scores share the same rank.

### 5.7 Leaderboard and Results

- Display player nicknames and scores.
- Update the leaderboard after each question.
- Show the current rankings during the game.
- Generate a final leaderboard after the game ends.
- Persist completed game results in MongoDB.
- Results should retain enough information to identify the quiz, game session, participants, and their final scores.

### 5.8 Reconnection

The platform must support basic reconnection.

- A player's identity must not depend on the Socket.IO `socket.id`.
- Each player receives a stable temporary session identity or token.
- After reconnecting, the server validates the session.
- The player should regain access to their active room and current game state.
- Their score and progress must be preserved.
- Expired or invalid sessions must be rejected.
- Reconnection must not allow a player to submit duplicate answers.

## 6. Non-Functional Requirements

### 6.1 Performance

- Support up to **100 players in one room**.
- Deliver questions and leaderboard updates to room participants with low latency.
- Use Redis for frequently accessed active game state.
- Avoid unnecessary MongoDB operations during active gameplay.
- Keep timer and answer-deadline handling on the server.

### 6.2 Reliability

- Prevent duplicate answer submissions.
- Prevent unauthorized game-control actions.
- Maintain consistent scores across participants.
- Handle player disconnections without losing their active game progress.
- Clean up expired rooms and temporary game data.

### 6.3 Security

- Hash host passwords.
- Protect authenticated host endpoints.
- Validate all client input.
- Never trust client-submitted scores or correctness claims.
- Keep correct answers and scoring logic on the server.
- Validate Socket.IO events and room membership.
- Apply suitable rate limits to authentication and room-joining operations.
- Store secrets and credentials in environment variables.

### 6.4 Maintainability

- Use a modular monolith architecture.
- Separate routes, controllers, services, models, middleware, and socket handlers.
- Keep business logic separate from transport logic.
- Maintain consistent REST API and Socket.IO event contracts.
- Use reusable frontend components.

## 7. MVP Scope

The first production-ready version includes:

1. Host registration and login.
2. Quiz creation, editing, viewing, and deletion.
3. Multiple-choice questions with four options.
4. Room creation with a unique room code.
5. A maximum of 100 players per room.
6. Player nickname-based joining.
7. A real-time lobby.
8. Host-controlled game start and progression.
9. Synchronized question delivery.
10. Server-controlled question timers.
11. Answer validation and scoring.
12. Live leaderboard.
13. Final game results.
14. Basic player reconnection.
15. MongoDB persistence for application data and completed results.
16. Redis storage for active game state.
17. Docker-based local development.
18. Production deployment.

## 8. Features Excluded from the MVP

The following features are explicitly out of scope for the initial release:

- Permanent player accounts and profiles.
- Team-based games.
- Player chat or messaging.
- AI-generated quizzes.
- Image, video, and audio questions.
- Public quiz marketplace.
- Payments and subscriptions.
- Speed-based scoring bonuses.
- Multiple game modes.
- Advanced analytics.
- Social media integrations.

These can be considered after the core platform is stable.

## 9. Business and System Constraints

- Each question has exactly four answer options.
- Each question has exactly one correct option.
- A quiz can contain multiple questions, with no fixed application-level maximum.
- A room can contain at most 100 players.
- Players join using a nickname and temporary session identity.
- A player can submit only one answer per question.
- The server is authoritative for timers, answer validation, and scoring.
- The host starts and controls the game.
- One room runs one selected quiz per game session.
- Completed game results are stored persistently.
- The initial deployment targets a single backend instance.
- Practical technical limits such as request size, memory usage, and processing time must still be enforced.

## 10. Future Enhancements

Possible future improvements include:

- Multiple backend instances.
- Socket.IO Redis adapter for cross-instance event broadcasting.
- Increased system-wide concurrent player capacity.
- Additional question types.
- Configurable scoring systems.
- Player accounts and game history.
- Advanced analytics and reports.
- Additional game modes.
- AI-assisted quiz creation.

These features must not complicate the MVP architecture unnecessarily.

## 11. MVP Success Criteria

The MVP is considered successful when:

- A host can register and log in.
- A host can create and manage a quiz.
- A host can create a room with a unique code.
- Up to 100 players can join one room.
- Players can join using nicknames without permanent accounts.
- The host can start and control the game.
- All players receive synchronized questions.
- The server enforces question deadlines.
- Answers are validated and scores are calculated correctly.
- The leaderboard updates after each question.
- Players can reconnect without losing their progress.
- Final results are persisted.
- The application can be deployed and used by multiple participants.

---

**Document status:** Finalized baseline  
**Version:** 1.1  
**Next document:** `02_TECH_STACK_AND_ARCHITECTURE.md`


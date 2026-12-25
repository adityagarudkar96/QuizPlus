# QuizPulse — Development and Quality Guidelines

**Document:** 05_DEVELOPMENT_AND_QUALITY_GUIDELINES.md  
**Version:** 1.0  
**Status:** Initial Development Plan  
**Project:** QuizPulse

---

# 1. Development Philosophy

QuizPulse must be developed incrementally.

The coding agent must not generate the entire application in one step.

Development should follow these principles:

1. Build working functionality phase by phase.
2. Complete and verify one phase before moving to the next.
3. Prefer simple, maintainable solutions over unnecessary abstractions.
4. Follow the architecture defined in Document 02.
5. Follow the database design defined in Document 03.
6. Follow the API and Socket.IO contracts defined in Document 04.
7. Do not introduce unapproved features.
8. Keep frontend and backend implementation consistent.
9. Test important functionality before marking it complete.
10. Update documentation when implementation decisions change.

The objective is to build a functional, secure, scalable foundation without making the initial version unnecessarily complex.

---

# 2. Development Phases

## Phase 1 — Project Foundation and Authentication

### Objective

Establish the project structure, configure the development environment, connect databases, and implement host authentication.

### Tasks

**Project setup**
- Configure frontend using React and Vite.
- Configure backend using Node.js and Express.
- Set up the agreed folder structures.
- Configure environment variables.
- Configure Git and `.gitignore`.
- Configure Tailwind CSS.
- Configure Axios and Socket.IO client.
- Set up centralized frontend API and socket services.

**Backend setup**
- Create Express application.
- Create HTTP server.
- Attach Socket.IO to the same HTTP server.
- Configure CORS.
- Connect MongoDB.
- Connect Redis.
- Add centralized error handling.
- Add a health-check endpoint.

**Authentication**
- Create User model.
- Implement registration.
- Implement login.
- Hash passwords using bcrypt.
- Implement JWT authentication.
- Use secure HTTP-only cookies.
- Implement current-user endpoint.
- Implement logout.
- Protect host-only routes.

**Frontend**
- Create registration page.
- Create login page.
- Create basic dashboard layout.
- Implement protected routes.
- Implement authentication state.

### Completion criteria

- Frontend and backend run successfully.
- MongoDB connection works.
- Redis connection works.
- Host can register and log in.
- Duplicate email registration is rejected.
- Protected endpoints reject unauthenticated requests.
- Logout clears authentication correctly.
- Authentication works after page refresh.

---

## Phase 2 — Quiz Management

### Objective

Allow authenticated hosts to create, manage, and view quizzes.

### Tasks

**Backend**
- Create Quiz model.
- Implement quiz creation API.
- Implement fetch-all-quizzes API.
- Implement fetch-quiz-by-ID API.
- Implement quiz update API.
- Implement quiz deletion API.
- Add validation.
- Verify quiz ownership.
- Prevent deletion of quizzes used by active games.

**Frontend**
- Create host dashboard.
- Display host quizzes.
- Create quiz creation page.
- Add dynamic question forms.
- Allow exactly four options per question.
- Allow selection of one correct option.
- Allow configuration of question time limits.
- Implement quiz editing.
- Implement quiz deletion.
- Add loading, success, and error states.

### Completion criteria

- Host can create quizzes.
- Host can add multiple questions.
- Host can edit and delete their quizzes.
- Every question has exactly four options.
- Every question has exactly one correct answer.
- Invalid quiz data is rejected.
- A host cannot access or modify another host's quizzes.

---

## Phase 3 — Rooms and Lobby

### Objective

Implement multiplayer rooms and allow players to join before the game begins.

### Tasks

**Backend**
- Implement room creation.
- Generate unique six-character room codes.
- Store room state in Redis.
- Implement room joining.
- Implement player identity generation.
- Implement secure player session tokens.
- Enforce the 100-player room limit.
- Implement player disconnect handling.
- Implement voluntary room leaving.
- Implement room expiration and cleanup.
- Implement host authorization for room management.

**Frontend**
- Create room creation interface.
- Display generated room code.
- Create player join page.
- Allow players to enter room code and nickname.
- Create host lobby screen.
- Create player waiting screen.
- Display live player count.
- Display joined players.
- Display connection status.
- Implement host start button.

**Real-time functionality**
- Connect frontend to Socket.IO.
- Handle room creation and joining.
- Broadcast player join and leave updates.
- Handle socket disconnections.
- Handle player reconnection using stable identity.

### Completion criteria

- Host can create a room using an existing quiz.
- A unique six-character room code is generated.
- Players can join using the room code.
- Maximum 100 players are allowed per room.
- Host and players see lobby updates.
- Unauthorized users cannot control rooms.
- Player sessions survive page refresh within their validity period.
- Disconnected players can reconnect without losing identity.

---

## Phase 4 — Live Quiz Gameplay

### Objective

Implement synchronized multiplayer gameplay with server-controlled timers, answer validation, scoring, and leaderboards.

### Tasks

**Game management**
- Implement game start.
- Implement game lifecycle and state transitions.
- Load quiz data for the active game.
- Broadcast questions to players.
- Maintain current question index.
- Implement host-controlled next-question operation.
- Implement server-controlled question deadlines.

**Answer handling**
- Implement answer submission.
- Validate player identity.
- Validate room and question.
- Reject duplicate answers.
- Reject late answers.
- Validate selected option.
- Calculate scores on the backend.
- Record unanswered players.

**Leaderboard**
- Calculate temporary scores in Redis.
- Generate rankings.
- Handle tied scores correctly.
- Broadcast leaderboard after each question.
- Reveal correct answers after answer acceptance closes.

**Frontend**
- Create host game screen.
- Create player question screen.
- Display question timer.
- Implement answer selection.
- Display answer submission status.
- Create answer reveal screen.
- Create leaderboard screen.
- Add host next-question controls.
- Create final results screen.

### Completion criteria

- Host can start a game.
- All eligible players receive the same question.
- Server controls question deadlines.
- Players can submit only one accepted answer per question.
- Correct answers receive 100 points.
- Incorrect and unanswered questions receive zero points.
- Late answers are rejected.
- Correct answers are not exposed prematurely.
- Leaderboard updates correctly.
- Host controls game progression.
- Game completes after all questions are finished.

---

## Phase 5 — Results, Reliability, Testing, and Deployment

### Objective

Persist completed results, improve reliability, test the complete system, and deploy QuizPulse.

### Tasks

**Result persistence**
- Create GameResult model.
- Calculate final scores and rankings.
- Save completed results to MongoDB.
- Implement result history APIs.
- Display completed results to hosts.
- Clean up Redis data only after successful persistence.

**Reliability**
- Improve player reconnection.
- Handle host disconnection and reconnection.
- Handle backend errors.
- Handle Redis connection failures.
- Prevent duplicate result persistence.
- Handle abandoned rooms.
- Implement safe cleanup.

**Testing**
- Add backend unit tests.
- Add API integration tests.
- Add Socket.IO integration tests.
- Add frontend component tests.
- Test authentication and authorization.
- Test concurrent answer submissions.
- Test duplicate answer protection.
- Test reconnection.
- Test room capacity.
- Test complete game lifecycle.

**Deployment**
- Create production Dockerfile.
- Configure Docker Compose for local development.
- Configure production environment variables.
- Deploy backend.
- Configure MongoDB Atlas.
- Configure managed Redis.
- Deploy frontend.
- Configure CORS and Socket.IO origins.
- Verify production connectivity.
- Test a complete game using multiple devices or browser sessions.

### Completion criteria

- Completed games are persisted in MongoDB.
- Game history is available to the host.
- Redis cleanup does not delete unpersisted results.
- Reconnection works during active gameplay.
- Important edge cases are tested.
- Frontend and backend are deployed.
- Multiple participants can play a complete game in production.
- No secrets are committed to GitHub.

---

# 3. Coding Standards

## 3.1 General

- Use JavaScript ES Modules.
- Use `async/await` for asynchronous operations.
- Use meaningful variable and function names.
- Keep functions focused on one responsibility.
- Avoid duplicate code.
- Avoid unnecessary dependencies.
- Do not use hardcoded credentials.
- Use environment variables for configuration.
- Keep code readable and easy to explain.

## 3.2 Backend

- Use controllers for HTTP request handling.
- Use services for business logic.
- Use models for MongoDB schemas.
- Use middleware for authentication and validation.
- Use separate Socket.IO event handlers.
- Keep socket handlers small.
- Handle asynchronous errors consistently.
- Validate all incoming data.
- Do not expose internal errors or sensitive information to clients.
- Avoid direct database operations scattered throughout controllers and socket handlers.

## 3.3 Frontend

- Use reusable React components.
- Keep pages separate from reusable components.
- Use React hooks appropriately.
- Avoid unnecessary global state.
- Keep API and Socket.IO communication in service modules.
- Handle loading, error, and empty states.
- Keep UI state synchronized with authoritative server events.
- Do not calculate official game scores on the frontend.
- Do not hardcode production URLs.

## 3.4 Naming conventions

| Item | Convention | Example |
|---|---|---|
| React components | PascalCase | `QuizCard.jsx` |
| React hooks | camelCase with `use` | `useSocket.js` |
| Controllers | camelCase | `quiz.controller.js` |
| Services | camelCase | `game.service.js` |
| Models | PascalCase | `GameResult.js` |
| Routes | camelCase | `quiz.routes.js` |
| Constants | UPPER_SNAKE_CASE | `MAX_PLAYERS` |
| Socket events | namespace:action | `game:start` |

Follow existing project conventions if they are already established and consistent.

---

# 4. Security Requirements

Security must be considered throughout development, not postponed until deployment.

### Authentication and authorization

- Hash passwords using bcrypt.
- Use signed JWTs.
- Store host JWTs in HTTP-only cookies.
- Protect host-only APIs and socket operations.
- Validate host ownership before modifying quizzes or controlling rooms.
- Use stable player IDs and secure session tokens.
- Do not treat a socket connection as automatic room authorization.

### Input validation

- Validate request bodies.
- Validate query parameters and URL parameters.
- Validate Socket.IO event payloads.
- Restrict nickname length and allowed characters.
- Restrict room code format.
- Validate question options and answer indexes.
- Prevent malformed or excessively large payloads.

### Game security

- Server determines correct answers.
- Server determines scores.
- Server controls deadlines.
- Server validates game state transitions.
- Players cannot trigger host-only operations.
- Players cannot submit answers for other players.
- Duplicate answer submissions must be prevented.
- Correct answers must remain hidden during active questions.

### Infrastructure security

- Never commit `.env` files.
- Use `.env.example` with placeholders.
- Restrict production CORS origins.
- Use HTTPS in production.
- Protect MongoDB and Redis credentials.
- Avoid logging credentials and session tokens.
- Apply reasonable rate limits to authentication and room joining.

---

# 5. Testing Strategy

Testing must cover both normal operation and failure scenarios.

## 5.1 Backend unit tests

Test individual services and functions.

Examples:

- Password hashing.
- Quiz validation.
- Score calculation.
- Ranking calculation.
- Room code generation.
- Answer validation.
- Game state transitions.

## 5.2 REST API tests

Test:

- Registration.
- Login and logout.
- Authentication.
- Quiz CRUD.
- Ownership restrictions.
- Result history.
- Invalid payloads.
- Unauthorized access.

## 5.3 Socket.IO tests

Test:

- Host connection.
- Player connection.
- Room creation.
- Room joining.
- Room capacity.
- Lobby updates.
- Game start.
- Question broadcasting.
- Answer submission.
- Duplicate answer rejection.
- Late answer rejection.
- Leaderboard updates.
- Host-only next-question control.
- Player reconnection.
- Game completion.

## 5.4 Important edge cases

| Scenario | Expected behavior |
|---|---|
| Invalid room code | Reject joining |
| Room is full | Reject additional player |
| Duplicate nickname | Apply the configured nickname policy |
| Host starts empty room | Reject starting |
| Player submits twice | Accept only one answer |
| Player submits after deadline | Reject answer |
| Player refreshes during game | Restore session and game state |
| Host disconnects | Preserve room and allow host recovery |
| Redis temporarily unavailable | Fail safely without accepting unverified game actions |
| MongoDB result save fails | Preserve enough state for retry |
| Game completed twice | Do not create duplicate results |

---

# 6. Performance and Load Testing

QuizPulse has a design target of 100 players per room.

The implementation must be tested under realistic multiplayer conditions.

### Initial load test

Simulate:

- One host.
- 100 players in a single room.
- Simultaneous question delivery.
- Concurrent answer submissions.
- Leaderboard updates.
- Player disconnects and reconnections.

### Measure

- Room joining time.
- Question broadcast latency.
- Answer processing time.
- Leaderboard update time.
- Backend CPU and memory usage.
- Redis response time.
- MongoDB query performance.
- Socket connection stability.

### Performance rules

- Do not query MongoDB for every timer update.
- Keep active game data in Redis.
- Avoid unnecessary broadcasts.
- Avoid repeatedly sending large payloads.
- Use efficient Redis operations.
- Prevent blocking operations in the Node.js event loop.
- Avoid introducing complex infrastructure before profiling identifies a need.

The 100-player target must be validated through load testing. Do not claim the platform supports a tested capacity until testing confirms it.

---

# 7. Docker and Local Development

Docker will be used to make local development consistent.

### Expected services

```text
QuizPulse
   |
   +-- Frontend
   |
   +-- Backend
   |
   +-- MongoDB (optional local service)
   |
   +-- Redis
```

MongoDB Atlas may be used instead of a local MongoDB container.

### Requirements

- Create a backend Dockerfile.
- Create a frontend Dockerfile when needed for containerized development or deployment.
- Create Docker Compose configuration for local services.
- Use environment variables.
- Keep persistent database data in Docker volumes when running local MongoDB.
- Do not store secrets inside Docker images.
- Keep `.dockerignore` files updated.
- Verify the complete application using Docker before deployment.

Docker Compose is primarily for local development. Production services may be deployed independently.

---

# 8. Git and Version Control

Use Git throughout development.

### Suggested branch strategy

```text
main
  |
  +-- develop
        |
        +-- feature/authentication
        +-- feature/quiz-management
        +-- feature/rooms
        +-- feature/gameplay
        +-- feature/results
        +-- fix/bug-description
```

For solo development, a simpler workflow using `main` and short-lived feature branches is acceptable.

### Commit conventions

Use descriptive commit messages.

Examples:

```text
feat: implement host authentication
feat: add quiz creation
feat: implement room joining
feat: add live leaderboard
fix: prevent duplicate answer submission
test: add socket reconnection tests
docs: update deployment instructions
```

Never commit:

- `.env` files.
- Passwords.
- JWT secrets.
- Database credentials.
- Player session tokens.

---

# 9. Deployment Guidelines

### Frontend

- Deploy on Vercel.
- Configure the backend API URL.
- Configure the Socket.IO server URL.
- Verify production environment variables.
- Verify page routing and refresh behavior.

### Backend

- Deploy the Node.js application on Railway.
- Use Docker for deployment.
- Configure production environment variables.
- Configure CORS.
- Configure Socket.IO origins.
- Verify database connections.
- Verify graceful shutdown behavior.

### Database

- Use MongoDB Atlas.
- Configure database access securely.
- Create appropriate indexes.
- Use a dedicated production database.

### Redis

- Use a managed Redis service.
- Configure secure connections.
- Configure persistence and memory policies appropriately.
- Verify expiration and cleanup behavior.

### Production verification

Before considering deployment complete:

1. Register a host.
2. Create a quiz.
3. Create a room.
4. Join using multiple player sessions.
5. Start the game.
6. Submit answers.
7. Verify scoring.
8. Verify leaderboard.
9. Complete the game.
10. Verify result persistence.
11. Verify player reconnection.
12. Verify cleanup.

---

# 10. Definition of Done

A feature is not complete merely because its code has been generated.

A feature is considered complete only when:

- The implementation matches the project requirements.
- Inputs are validated.
- Authorization is enforced.
- Expected behavior works.
- Error cases are handled.
- Relevant tests pass.
- No obvious regression is introduced.
- Documentation is updated where necessary.
- The coding agent reports what was implemented and tested.

---

# 11. Coding Agent Workflow

For every development task, the coding agent must follow this workflow:

### Step 1 — Understand

Read the relevant project context documents and inspect existing code before making changes.

### Step 2 — Plan

Identify the files that need to be created or modified.

Explain the implementation approach briefly before making large changes.

### Step 3 — Implement

Make focused changes that follow the approved architecture.

Do not rewrite unrelated parts of the application.

### Step 4 — Verify

Run relevant checks and tests.

Fix errors caused by the implementation before considering the task complete.

### Step 5 — Review

Check for:

- Security problems.
- Duplicate logic.
- Broken imports.
- Missing error handling.
- Incorrect API or Socket.IO contracts.
- Unnecessary dependencies.

### Step 6 — Report

After each task, report:

1. What was implemented.
2. Files created or modified.
3. Tests and commands executed.
4. Test results.
5. Known limitations.
6. Recommended next task.

Do not claim a test passed unless it was actually executed.

---

# 12. Scope Control

The initial MVP must remain focused.

Do not implement the following unless explicitly approved:

- Player accounts and profiles.
- Teams.
- Chat.
- AI-generated quizzes.
- Image, audio, or video questions.
- Payments or subscriptions.
- Quiz marketplace.
- Multiple scoring modes.
- Speed-based bonus scoring.
- Advanced analytics.
- Social integrations.
- Microservices.
- Multi-instance backend deployment.

Future improvements must not delay completion of the core multiplayer quiz experience.

---

# 13. Final Development Checklist

## Foundation
- [ ] Frontend setup
- [ ] Backend setup
- [ ] MongoDB connection
- [ ] Redis connection
- [ ] Authentication
- [ ] Environment configuration

## Quiz Management
- [ ] Quiz creation
- [ ] Quiz editing
- [ ] Quiz deletion
- [ ] Quiz listing
- [ ] Question validation

## Rooms and Lobby
- [ ] Room creation
- [ ] Unique room code
- [ ] Player joining
- [ ] 100-player limit
- [ ] Live lobby
- [ ] Player reconnection

## Gameplay
- [ ] Game start
- [ ] Question broadcasting
- [ ] Server-controlled timer
- [ ] Answer submission
- [ ] Duplicate answer protection
- [ ] Scoring
- [ ] Answer reveal
- [ ] Leaderboard
- [ ] Host-controlled progression
- [ ] Game completion

## Results and Deployment
- [ ] Result persistence
- [ ] Game history
- [ ] Redis cleanup
- [ ] Backend testing
- [ ] Frontend testing
- [ ] Socket.IO testing
- [ ] Load testing
- [ ] Docker setup
- [ ] Production deployment

---

**End of Document 05**
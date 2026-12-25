

# QuizPulse — Tech Stack and Architecture

**Document:** 02_TECH_STACK_AND_ARCHITECTURE.md  
**Version:** 1.0  
**Status:** Initial baseline

## 1. Architecture Overview

QuizPulse uses a client-server architecture.

The React frontend communicates with the backend through two channels:

1. **REST API:** Authentication, quiz management, room creation, and fetching persistent data.
2. **Socket.IO:** Real-time room updates, player joining, questions, answers, timers, and leaderboards.

The backend uses MongoDB for permanent data and Redis for temporary active game state.

### High-level architecture

```text
                    QUIZPULSE
                        |
             +----------+----------+
             |                     |
        React Client          React Client
          (Host)                (Player)
             |                     |
             +----------+----------+
                        |
                  Backend Server
                   Node.js
                   Express
                        |
             +----------+----------+
             |                     |
          REST API              Socket.IO
             |                     |
             +----------+----------+
                        |
                 Backend Services
                        |
             +----------+----------+
             |                     |
          MongoDB                 Redis
       Persistent Data        Active Game State
```

## 2. Technology Stack

### 2.1 Frontend

| Technology | Responsibility |
|---|---|
| React | Build the user interface |
| Vite | Development server and build tooling |
| Tailwind CSS | Styling and responsive layouts |
| Axios | REST API requests |
| Socket.IO Client | Real-time communication |
| React Router | Client-side navigation |

### 2.2 Backend

| Technology | Responsibility |
|---|---|
| Node.js | JavaScript runtime |
| Express.js | REST API and middleware |
| Socket.IO | Real-time communication |
| MongoDB | Persistent database |
| Mongoose | MongoDB object modeling |
| Redis | Active game state and temporary data |
| ioredis | Redis client |
| JWT | Host authentication |
| bcrypt | Password hashing |
| dotenv | Environment configuration |

### 2.3 Development and Deployment

| Technology | Responsibility |
|---|---|
| Git and GitHub | Version control |
| Docker | Containerization |
| Docker Compose | Local multi-service development |
| MongoDB Atlas | Managed MongoDB deployment |
| Vercel | Frontend deployment |
| Railway | Backend deployment |
| Managed Redis | Production Redis service |

The exact hosting providers can change without changing the application architecture.

## 3. Architectural Pattern

QuizPulse will use a **Modular Monolith**.

This means:

- One backend application.
- One deployment unit for the backend.
- Multiple internal modules with separate responsibilities.
- Shared application configuration and services.
- No microservices in the MVP.

### Why this architecture?

A modular monolith is appropriate because the project is being developed as an MVP and has a manageable number of core features.

It provides:

- Easier development and debugging.
- Simpler deployment.
- Less infrastructure overhead.
- Clear separation of responsibilities.
- A path toward future scaling.

Modules should communicate through well-defined service interfaces rather than directly depending on unrelated implementation details.

## 4. Frontend Architecture

The frontend has two primary user experiences.

### 4.1 Host Interface

The host interface includes:

- Registration and login.
- Dashboard.
- Quiz list.
- Quiz creation and editing.
- Room creation.
- Game lobby.
- Game control screen.
- Live leaderboard.
- Final results.

### 4.2 Player Interface

The player interface includes:

- Join room using code.
- Nickname entry.
- Waiting lobby.
- Current question and answer options.
- Answer submission feedback.
- Question result.
- Live leaderboard.
- Final results.

### 4.3 Frontend Responsibilities

The frontend is responsible for:

- Displaying application data.
- Managing local UI state.
- Sending REST API requests.
- Establishing and maintaining Socket.IO connections.
- Listening for server events.
- Sending player answers and host commands.
- Displaying connection and reconnection status.

The frontend must not calculate authoritative scores, decide whether an answer is correct, or control the official game timer.

### 4.4 Suggested Frontend Structure

```text
client/
└── src/
    ├── assets/
    ├── components/
    │   ├── common/
    │   ├── quiz/
    │   ├── room/
    │   └── game/
    ├── pages/
    │   ├── auth/
    │   ├── host/
    │   ├── player/
    │   └── results/
    ├── layouts/
    ├── context/
    ├── hooks/
    ├── services/
    │   ├── api.js
    │   └── socket.js
    ├── utils/
    ├── App.jsx
    └── main.jsx
```

This is the proposed structure. Create additional folders only when they have a clear purpose.

## 5. Backend Architecture

The backend handles authentication, data management, room management, and real-time gameplay.

### 5.1 Backend Responsibilities

**Express REST API**
- Host registration and login.
- Quiz CRUD operations.
- Room creation.
- Fetching quiz and result data.

**Socket.IO**
- Player connection and disconnection.
- Room joining and lobby updates.
- Game start and progression events.
- Question delivery.
- Answer submission.
- Leaderboard broadcasting.
- Player reconnection.

**Services**
- Business logic.
- Quiz validation.
- Room lifecycle.
- Game lifecycle.
- Answer validation.
- Score calculation.
- Redis operations.
- Result persistence.

### 5.2 Suggested Backend Structure

```text
server/
└── src/
    ├── config/
    │   ├── db.js
    │   ├── redis.js
    │   └── socket.js
    ├── controllers/
    ├── middleware/
    ├── models/
    ├── routes/
    ├── services/
    ├── sockets/
    │   ├── handlers/
    │   └── middleware/
    ├── utils/
    ├── validators/
    ├── app.js
    └── server.js
```

### 5.3 Layer Responsibilities

| Layer | Responsibility |
|---|---|
| Routes | Define REST endpoints |
| Controllers | Handle HTTP requests and responses |
| Middleware | Authentication, validation, error handling |
| Models | MongoDB schemas and database operations |
| Services | Business logic and application operations |
| Socket handlers | Handle real-time client events |
| Validators | Validate incoming data |
| Config | Database, Redis, and server configuration |
| Utils | Reusable helper functions |

Controllers and Socket.IO handlers should call services instead of duplicating business logic.

## 6. Communication Architecture

### 6.1 REST API Communication

Use REST for operations that request or modify persistent application resources.

Examples:

- Register host.
- Login host.
- Create quiz.
- Update quiz.
- Delete quiz.
- Fetch quizzes.
- Create game room.
- Fetch completed game results.

REST requests use JSON payloads and standard HTTP response codes.

### 6.2 Socket.IO Communication

Use Socket.IO for real-time game interactions.

Examples:

- Player joins a room.
- Player leaves or disconnects.
- Host starts the game.
- Server broadcasts a question.
- Player submits an answer.
- Server publishes question results.
- Server broadcasts the leaderboard.
- Host advances to the next question.

Socket.IO is used for live communication, not as a replacement for the REST API.

### 6.3 Socket.IO Server Setup

Express and Socket.IO must use the same HTTP server.

Conceptual setup:

```js
import express from "express";
import http from "http";
import { Server } from "socket.io";

const app = express();

const httpServer = http.createServer(app);

const io = new Server(httpServer, {
    cors: {
        origin: process.env.CLIENT_URL,
        methods: ["GET", "POST"],
        credentials: true
    }
});

httpServer.listen(process.env.PORT);
```

The application must not start Express and Socket.IO on separate HTTP servers.

## 7. Data Storage Architecture

QuizPulse uses two storage systems for different purposes.

### 7.1 MongoDB — Persistent Storage

MongoDB stores information that must survive backend restarts.

Examples:

- Host accounts.
- Quizzes.
- Questions and answer options.
- Completed game records.
- Final player scores and results.

MongoDB is the source of truth for persistent application data.

### 7.2 Redis — Temporary Game Storage

Redis stores frequently accessed information required during active gameplay.

Examples:

- Active room information.
- Room membership.
- Temporary player sessions.
- Current question index.
- Question deadlines.
- Submitted answers.
- Current scores.
- Live leaderboard data.

Redis is the source of truth for the active game session while it is running.

### 7.3 Why Both?

MongoDB and Redis solve different problems.

| MongoDB | Redis |
|---|---|
| Persistent storage | Temporary active state |
| Host accounts | Active player sessions |
| Quiz data | Live room state |
| Completed results | Current answers |
| Historical records | Current scores and timers |

Do not use MongoDB as the primary store for rapidly changing active game state.

Do not use Redis as the only permanent store for completed game results.

The detailed schemas and key conventions are defined in `03_DATABASE_AND_REDIS_DESIGN.md`.

## 8. Real-Time Game Architecture

### 8.1 Room-Based Communication

Every game session has a unique room code.

Players joining a game are added to the corresponding Socket.IO room.

Room-specific broadcasts should use:

```js
io.to(roomCode).emit("event-name", payload);
```

This ensures that only participants in the relevant room receive its game events.

### 8.2 Server-Controlled Gameplay

The server is authoritative for:

- Current question.
- Question start and end times.
- Answer acceptance.
- Correct-answer validation.
- Score calculation.
- Leaderboard updates.
- Game status.

The frontend only displays the state received from the server.

### 8.3 Timer Architecture

The server starts a timer when a question becomes active.

The server stores the authoritative deadline and rejects answers received after that deadline.

The frontend displays a countdown based on server-provided timing information.

The frontend countdown is visual only. It must never decide whether an answer is late.

### 8.4 Host-Controlled Progression

The host controls:

- Starting the game.
- Advancing to the next question.
- Ending the game.

The backend verifies that the requesting socket belongs to the authenticated host who owns the game session.

The server remains responsible for enforcing the correct game state transitions.

## 9. Reconnection Architecture

A Socket.IO connection receives a temporary `socket.id`. This ID must not be used as a permanent player identity.

QuizPulse will use a separate stable player session identity.

Proposed flow:

1. Player joins a room.
2. Backend creates a temporary player session.
3. Backend issues a session token or equivalent secure credential.
4. Frontend retains the credential for the active session.
5. If disconnected, the client reconnects.
6. Client presents the existing credential.
7. Backend validates the credential against Redis.
8. Backend restores room membership and sends the latest game state.

A reconnection must not reset the player's score or allow duplicate answers.

Session expiry and cleanup rules will be defined in the Redis design document.

## 10. Deployment Architecture

### 10.1 Initial Deployment

```text
                  Internet
                     |
              React Frontend
                  Vercel
                     |
                HTTPS / WSS
                     |
             Node.js Backend
                  Railway
                     |
             +-------+-------+
             |               |
          MongoDB           Redis
          Atlas        Managed Redis
```

### 10.2 Deployment Responsibilities

**Frontend**
- Build the React application.
- Deploy the static frontend.
- Configure the production backend URL.
- Connect using HTTPS and secure WebSocket transport.

**Backend**
- Run the Express and Socket.IO application.
- Connect to MongoDB and Redis.
- Read secrets and configuration from environment variables.
- Expose REST and Socket.IO endpoints.

**MongoDB**
- Store persistent application data.
- Use appropriate indexes.
- Restrict production access.

**Redis**
- Store temporary active game data.
- Apply suitable expiry and cleanup rules.
- Restrict access to the backend.

### 10.3 Docker Usage

Docker will be used for consistent local development.

Docker Compose will run the services required for local development, such as:

- Backend.
- Frontend.
- MongoDB.
- Redis.

The production deployment does not have to run every service through one Docker Compose file. Each service can be deployed independently.

## 11. Scalability Strategy

### Initial Version

- One backend instance.
- One MongoDB deployment.
- One Redis deployment.
- Maximum 100 players per room.
- Redis-backed active game state.

### Future Version

If multiple backend instances are introduced:

- Use a Socket.IO Redis adapter for cross-instance event broadcasting.
- Keep active game state in shared Redis rather than process-local memory.
- Ensure host and player sessions can be validated across instances.
- Handle concurrent updates safely.
- Add load balancing and production monitoring.

**Important distinction:** Redis game-state storage and the Socket.IO Redis adapter serve different purposes.

- Redis game-state storage stores application data such as rooms, answers, scores, and deadlines.
- The Socket.IO Redis adapter distributes Socket.IO room broadcasts between backend instances.

One does not automatically replace the other.

## 12. Architectural Rules

The following rules must be followed during development:

1. Use a modular monolith for the initial release.
2. Keep business logic inside service modules.
3. Keep controllers focused on HTTP request handling.
4. Keep Socket.IO handlers focused on event handling.
5. Use MongoDB for persistent application data.
6. Use Redis for temporary active game state.
7. Never trust client-side scoring or timer decisions.
8. Never expose correct answers before the answer period ends.
9. Never use `socket.id` as a permanent player identifier.
10. Validate host permissions for all host-only actions.
11. Use the same HTTP server for Express and Socket.IO.
12. Keep secrets outside source code.
13. Avoid adding unnecessary infrastructure or dependencies.
14. Keep REST API and Socket.IO contracts documented.
15. Update architecture documentation when an approved architectural decision changes.

### 12.1 Database Startup and Failure Handling (Confirmed Decision)

- **MongoDB (required dependency):** Must connect before the HTTP server starts listening. If the initial connection fails, log a clear error and exit with a non-zero exit code.
- **Redis (non-blocking dependency):** Attempt connection during startup without blocking the HTTP server. Configure `ioredis` reconnection/retry handling and `enableOfflineQueue: false` so Redis-dependent operations fail fast with a controlled `503 REDIS_UNAVAILABLE` error when disconnected. Track actual readiness (`status === "ready"`); never report connected just because the client object exists.
- **Host authentication independence:** Host authentication uses MongoDB and stateless HTTP-only JWT cookies, so it must keep working when Redis is unavailable.
- **Health endpoint (`GET /api/health`):** Returns HTTP `200` with `status: "ok"` when MongoDB and Redis are connected; HTTP `503` with `status: "degraded"` when MongoDB is connected and Redis is unavailable; HTTP `503` with `status: "unavailable"` when MongoDB is disconnected.

## 13. Related Documents

- `01_PROJECT_SPECIFICATION.md` — Product requirements and MVP scope.
- `03_DATABASE_AND_REDIS_DESIGN.md` — MongoDB schemas and Redis structures.
- `04_API_AND_SOCKET_CONTRACTS.md` — REST API and Socket.IO contracts.
- `05_DEVELOPMENT_AND_QUALITY_GUIDELINES.md` — Development phases, coding standards, testing, and deployment guidelines.

---

**Document status:** Initial baseline  
**Version:** 1.0

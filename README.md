# QuizPulse — Real-Time Multiplayer Quiz Platform

QuizPulse is a real-time multiplayer quiz platform where hosts can create quizzes, launch live game rooms, and compete with players through synchronized question sessions and live leaderboards.

Built using React, Node.js, Socket.IO, MongoDB, and Redis, the platform focuses on real-time communication, server-authoritative gameplay, session management, and reliable result persistence.

## Features

### Host Features
- Host registration, login, and authentication.
- Create, edit, delete, and manage quizzes.
- Create multiplayer rooms with unique six-character room codes.
- Monitor players joining and leaving in real time.
- Start and control live quiz sessions.
- View answer progress, correct answers, and live leaderboards.
- Access saved game results and result history.

### Player Features
- Join games using a room code and nickname.
- No permanent player account required.
- Real-time lobby updates.
- Answer questions with server-controlled timers.
- Receive answer feedback and view leaderboards.
- Reconnect after page refresh or temporary disconnection.
- View personal final results and game standings.

### Gameplay and Reliability
- Up to 100 players per room.
- Server-authoritative question timers and scoring.
- One answer per player per question.
- 100 points for correct answers; no speed bonus.
- Competition-based leaderboard ranking.
- Redis-backed temporary game state.
- Persistent game results in MongoDB.
- Idempotent result persistence and background recovery.
- Graceful handling of disconnected players and incomplete games.

## Technology Stack

| Layer | Technologies |
|---|---|
| Frontend | React, Vite, Tailwind CSS |
| Routing | React Router |
| HTTP communication | Axios |
| Real-time communication | Socket.IO Client |
| Backend | Node.js, Express |
| Real-time server | Socket.IO |
| Database | MongoDB, Mongoose |
| Temporary game state | Redis, ioredis |
| Authentication | JWT, HTTP-only cookies, bcrypt |
| Deployment and containers | Docker, Docker Compose |

## Architecture

QuizPulse follows a modular monolithic architecture.

```text
                 React Frontend
                       |
             REST API + Socket.IO
                       |
                Node.js Server
                 /          \
                /            \
          Express API     Socket.IO
                |             |
             MongoDB         Redis
                |             |
        Persistent Data   Active Game State
        - Users           - Rooms
        - Quizzes         - Players
        - Game Results    - Sessions
                          - Timers
                          - Scores
```

### Important Engineering Decisions

- **Server-authoritative gameplay:** The backend controls timers, answer validation, scoring, and game progression.
- **Redis for temporary state:** Active multiplayer sessions are maintained separately from permanent database records.
- **Stable player identity:** Player sessions survive socket disconnections and browser refreshes without depending on `socket.id`.
- **Atomic game operations:** Redis Lua scripts protect critical operations against concurrent requests and duplicate submissions.
- **Result reliability:** Completed games are persisted idempotently using a unique `gameId`, with background recovery for temporary database failures.
- **Access control:** Hosts can access only their own quizzes and saved results. Players can restore their own game sessions using validated session credentials.

## Project Structure

```text
QuizPulse/
├── client/
│   └── React frontend
├── server/
│   └── Express and Socket.IO backend
├── docs/
│   ├── 01_PROJECT_SPECIFICATION.md
│   ├── 02_TECH_STACK_AND_ARCHITECTURE.md
│   ├── 03_DATABASE_AND_REDIS_DESIGN.md
│   ├── 04_API_AND_SOCKET_CONTRACTS.md
│   └── 05_DEVELOPMENT_AND_QUALITY_GUIDELINES.md
├── AGENTS.md
├── PROJECT_PROGRESS.md
├── docker-compose.yml
└── README.md
```

## Getting Started

### Prerequisites

- Node.js and npm
- Docker Desktop
- Git

### 1. Clone the Repository

```bash
git clone https://github.com/adityagarudkar96/QuizPlus.git
cd QuizPlus
```

### 2. Configure Environment Variables

Create the backend environment file using the provided example:

```bash
cd server
```

Copy `.env.example` to `.env` and configure the required values.

Create the frontend environment file similarly using `client/.env.example`, if provided.

Never commit actual credentials or environment files.

### 3. Start Using Docker Compose

From the project root:

```bash
docker compose up --build
```

This starts the configured application services and infrastructure.

### 4. Run Without Docker

Install backend dependencies:

```bash
cd server
npm install
npm run dev
```

In another terminal, install and start the frontend:

```bash
cd client
npm install
npm run dev
```

Configure MongoDB, Redis, and frontend/backend URLs according to the environment examples.

## Testing

The project includes automated tests and verification for critical application behavior, including:

- Authentication and authorization.
- Quiz creation and ownership.
- Room creation and player joining.
- Socket.IO communication and reconnection.
- Concurrent answer submissions.
- Server-side scoring and leaderboard calculations.
- Result persistence and recovery.
- Redis session expiry and cleanup.
- API and session security.

Run the test commands from the respective project directories. Refer to the package scripts for the available commands.

## Future Improvements

- Multi-instance backend scaling.
- Socket.IO Redis adapter for distributed real-time communication.
- Advanced quiz analytics.
- Additional question formats.
- More extensive performance and load testing.

## Author

**Aditya Garudkar**

Computer Engineering Student | Full-Stack Developer

- GitHub: [@adityagarudkar96](https://github.com/adityagarudkar96)

---

**Repository:** [QuizPulse — GitHub](https://github.com/adityagarudkar96/QuizPlus)


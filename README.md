# QuizPulse

A real-time multiplayer quiz platform where hosts create quizzes, invite players using room codes and conduct live quiz sessions.

## Features

Planned core features:

- Host registration and authentication.
- Quiz creation and management.
- Multiplayer rooms with unique room codes.
- Live player lobby.
- Real-time quiz gameplay.
- Server-controlled question timers.
- Backend-authoritative scoring.
- Live leaderboard.
- Persistent game results.
- Player reconnection support.

**Project status:** Under development.

## Technology Stack

### Frontend
- React
- Vite
- Tailwind CSS
- React Router
- Axios
- Socket.IO Client

### Backend
- Node.js
- Express
- Socket.IO
- MongoDB
- Mongoose
- Redis
- ioredis
- JWT
- bcrypt

## Project Structure

```text
QuizPulse/
├── client/
├── server/
├── docs/
│   ├── PROJECT_SPECIFICATION.md
│   ├── TECH_STACK_AND_ARCHITECTURE.md
│   ├── DATABASE_AND_REDIS_DESIGN.md
│   ├── API_AND_SOCKET_CONTRACTS.md
│   └── DEVELOPMENT_AND_QUALITY_GUIDELINES.md
├── AGENTS.md
├── PROJECT_PROGRESS.md
├── README.md
├── memory.md
└── ui-registry.md
```

## Prerequisites

Install:

- Node.js and npm.
- Git.
- MongoDB Atlas account or local MongoDB.
- Redis server or managed Redis.
- Docker Desktop (recommended for local development).

## Installation

Clone the repository:

```bash
git clone <YOUR_REPOSITORY_URL>
cd QuizPulse
```

Install backend dependencies:

```bash
cd server
npm install
```

Install frontend dependencies:

```bash
cd ../client
npm install
```

## Environment Variables

### Backend

Create `server/.env`:

```env
PORT=5000
MONGO_URI=
JWT_SECRET=
JWT_EXPIRES_IN=7d
REDIS_URL=
CLIENT_URL=http://localhost:5173
ROOM_TTL_SECONDS=3600
PLAYER_SESSION_TTL_SECONDS=86400
```

Use appropriate strong secrets and connection strings. Never commit this file.

### Frontend

Create `client/.env`:

```env
VITE_API_URL=http://localhost:5000/api
VITE_SOCKET_URL=http://localhost:5000
```

Only expose public frontend configuration in Vite environment variables. Never put private secrets in `VITE_` variables.

## Running Locally

Start the backend:

```bash
cd server
npm run dev
```

Start the frontend in another terminal:

```bash
cd client
npm run dev
```

Check the respective `package.json` files for the actual available scripts as development progresses.

## Architecture

QuizPulse uses a modular monolithic architecture.

- React handles the user interface.
- Express handles REST APIs.
- Socket.IO handles real-time communication.
- MongoDB stores persistent application data.
- Redis stores temporary active-game state.

The initial deployment uses one backend instance. Multi-instance scaling can be considered later.

## Development Workflow

Before implementation, read:

- `AGENTS.md`
- `PROJECT_PROGRESS.md`
- All five documents inside `docs/`

JSM Agent Skills workflow:

```text
/remember restore
/architect
Build
/review
/imprint (after UI components)
/remember save
```

Use `/recover` when problems require diagnosis.

Update `PROJECT_PROGRESS.md` after meaningful implementation tasks.

## Testing

Testing will include:

- Authentication and API testing.
- Quiz CRUD testing.
- Socket.IO integration testing.
- Multiplayer room testing.
- Reconnection testing.
- Scoring and leaderboard testing.
- Load testing with up to 100 players per room.

## Deployment Plan

Proposed deployment:

| Component | Platform |
|---|---|
| Frontend | Vercel |
| Backend | Railway |
| Database | MongoDB Atlas |
| Redis | Managed Redis provider |

Actual deployment configuration will be documented when implemented.

## License

This project is currently under development. License details can be added when decided.
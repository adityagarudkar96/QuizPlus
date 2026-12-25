# QuizPulse — Deployment Guide

This guide covers containerized local development via Docker Compose and production deployment preparation for QuizPulse.

## 1. Architecture Summary

- **Frontend (`client/`):** React + Vite static SPA built into `dist/` and served via Nginx (`client/Dockerfile`).
- **Backend (`server/`):** Express 5 + Socket.IO single HTTP server (`server/Dockerfile`).
- **MongoDB:** Persistent store for `users`, `quizzes`, and `gameresults` (required at startup).
- **Redis:** Temporary store for active rooms, gameplay state, player sessions, and unpersisted completed-game recovery queues (`quizpulse:games:unpersisted`). **Never expose Redis publicly.**

## 2. Local Development with Docker Compose

From the repository root:

```bash
docker compose up --build
```

Services started:
- `client`: `http://localhost:5173` (Nginx SPA + `/healthz`)
- `server`: `http://localhost:5000` (Express + Socket.IO + `/api/health`)
- `mongo`: internal network only (`quizpulse_mongo_data` volume)
- `redis`: internal network only with `--appendonly yes` (`quizpulse_redis_data` volume; **no host ports published**)

Verify health:

```bash
curl http://localhost:5000/api/health
```

Stop services (keeping volumes):

```bash
docker compose down
```

Remove volumes too (deletes local data):

```bash
docker compose down -v
```

> **Note:** `docker-compose.yml` uses `NODE_ENV=development` for local HTTP cookie compatibility (`secure: false`, `sameSite: "lax"`). Production **must** use `NODE_ENV=production` over HTTPS.

## 3. Production Environment Variables

### Backend (`server/`)

Copy [server/.env.example](../server/.env.example) and set real values in your hosting platform's secret store (never commit `.env`):

| Variable | Notes |
|---|---|
| `NODE_ENV` | `production` (enables `trust proxy`, `secure`/`sameSite: "none"` cookies, and 32-char `JWT_SECRET` check) |
| `PORT` | Provided by host (defaults to `5000`) |
| `MONGO_URI` | MongoDB Atlas connection string |
| `REDIS_URL` | Managed Redis TLS/private connection string (`rediss://...` recommended) |
| `JWT_SECRET` | Random secret, **minimum 32 characters** required in production |
| `JWT_EXPIRES_IN` | e.g., `7d` |
| `CLIENT_URL` | Exact HTTPS origin of deployed frontend (no trailing slash) |
| `ROOM_TTL_SECONDS` | Default `3600` (1 hour for active/waiting/unpersisted rooms) |
| `COMPLETED_ROOM_TTL_SECONDS` | Default `900` (15-min grace period after MongoDB persistence) |
| `PLAYER_SESSION_TTL_SECONDS` | Default `86400` |
| `RESULT_PERSIST_TIMEOUT_MS` | Default `5000` |
| `RESULT_PERSIST_RETRY_INTERVAL_MS` | Default `30000` |
| `RESULT_PERSIST_MAX_BACKOFF_MS` | Default `300000` (5 min cap) |
| `SHUTDOWN_TIMEOUT_MS` | Default `10000` (unref'd forced exit guard) |

### Frontend (`client/`)

Copy [client/.env.example](../client/.env.example) and configure build-time env vars:

| Variable | Notes |
|---|---|
| `VITE_API_URL` | `https://<backend-domain>/api` |
| `VITE_SOCKET_URL` | `https://<backend-domain>` |

## 4. Recommended Production Hosting Topology

- **Frontend:** Vercel (build `npm run build`, output `dist`, SPA rewrite to `index.html`).
- **Backend:** Railway (deploy `server/Dockerfile`; single instance in MVP since room timers and Socket.IO broadcasts are single-node).
- **Database:** MongoDB Atlas (dedicated DB, IP/access restrictions).
- **Redis:** Managed Redis over private network or TLS (`appendonly` persistence recommended). Never expose port `6379` publicly.

## 5. Health Checks & Graceful Shutdown

- **`GET /api/health`:**
  - `200 ok`: MongoDB connected + Redis connected.
  - `503 degraded`: MongoDB connected + Redis unavailable (host auth/quizzes/results still work).
  - `503 unavailable`: MongoDB disconnected.
- **Shutdown (`SIGINT` / `SIGTERM`):** Closes Socket.IO/HTTP server, stops persistence-recovery and game timers, disconnects Redis and MongoDB, with an unref'd safety timeout (`SHUTDOWN_TIMEOUT_MS`).

## 6. Post-Deployment Verification Checklist

1. `GET /api/health` returns `200` with `status: "ok"`.
2. Register and log in as a host (confirm HTTP-only `Secure`, `SameSite=None` cookie over HTTPS).
3. Create a quiz with multiple questions and launch a room.
4. Join from 2+ separate devices/browser sessions using the 6-char room code.
5. Start the game, answer questions, verify timers, answer reveal, private feedback, and tie ranking.
6. Refresh a player tab mid-game and after completion (within the 15-min grace window).
7. Confirm the completed game appears in `/results` and `/results/:resultId`, with no session tokens exposed.
8. Confirm quiz editing/deletion after completion preserves `quizTitle` in saved results.
9. Confirm another host receives `404` when requesting your result URL.

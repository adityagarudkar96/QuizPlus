# Memory — Phase 1 Foundation & Authentication

Last updated: 2026-12-25 19:01 IST

## What was built

- **Backend (`server/`):** Installed `mongoose`, `ioredis`, `jsonwebtoken`, `bcrypt`, `cookie-parser`, `express-rate-limit`. Implemented `src/config/{env,db,redis,socket}.js`, `src/models/User.js`, `src/validators/auth.validator.js`, `src/services/auth.service.js`, `src/controllers/auth.controller.js`, `src/middleware/{auth,rateLimit,error}.middleware.js`, `src/routes/{auth,health}.routes.js`, `src/utils/{AppError,asyncHandler,jwt,response}.js`, `src/app.js`, `src/server.js`, and `.env.example`.
- **Frontend (`client/`):** Installed `react-router-dom`. Enabled `@tailwindcss/vite` in `vite.config.js` and updated `index.html` and `src/index.css`. Implemented `src/services/{api,socket}.js`, `src/context/{AuthContext.jsx,useAuth.js}`, `src/components/common/{ProtectedRoute,PublicOnlyRoute}.jsx`, `src/layouts/AuthLayout.jsx`, `src/pages/auth/{LoginPage,RegisterPage}.jsx`, `src/pages/host/DashboardPage.jsx`, `src/App.jsx`, and `.env.example`.
- **Docs & hygiene:** Fixed `docs/` paths in `AGENTS.md` and `README.md`. Added root `.gitignore` and updated `server/.gitignore` and `client/.gitignore` to ignore `.env` and `.env.*` while keeping `!.env.example`. Recorded confirmed startup/health/auth/cookie decisions in `docs/TECH_STACK_AND_ARCHITECTURE.md` and `docs/API_AND_SOCKET_CONTRACTS.md`. Created `PROJECT_PROGRESS.md` and `ui-registry.md` (via `/imprint`).

## Decisions made

- **Database startup & health policy:** MongoDB is required and fails fast (non-zero exit) before the HTTP server listens; `User.init()` runs before listening so the unique email index exists on fresh DBs. Redis connects non-blockingly via `ioredis` (`enableOfflineQueue: false`, retry backoff, readiness tracked via `status === "ready"`). `requireRedisClient()` throws controlled `503 REDIS_UNAVAILABLE`. `GET /api/health` returns `200 ok` (both up), `503 degraded` (MongoDB up, Redis down), or `503 unavailable` (MongoDB down). Host auth works even when Redis is unavailable.
- **Auth & cookie rules:** `quizpulse_token` HTTP-only cookie with `path: "/"` and `maxAge` from `JWT_EXPIRES_IN`. Dev: `secure: false`, `sameSite: "lax"`. Prod: `secure: true`, `sameSite: "none"`. Logout clears with matching options. Name 2–50 trimmed chars, normalized lowercase email, password min 8 chars & max 72 UTF-8 bytes, bcrypt cost 10, duplicate email `409 EMAIL_ALREADY_EXISTS`, generic `401 Invalid email or password` on login failure.
- **Lean Phase 1 stack:** Hand-written auth validators (no `zod`); `express-rate-limit` on `/api/auth/register` and `/api/auth/login`. Express and Socket.IO share one HTTP server with CORS `CLIENT_URL` and `credentials: true`; client `socket.js` uses `autoConnect: false` and `withCredentials: true` (no game handlers yet).
- **UI baseline (`ui-registry.md`):** Dark slate & indigo theme (`bg-slate-950`, `bg-slate-900`, `border-slate-800`, `rounded-2xl`/`rounded-lg`, `indigo-600` primary accent, `rose-500` error banner).

## Problems solved

- **Unique email cold-start gap:** Integration testing caught duplicate-email returning `201` on a freshly dropped DB before Mongoose created the unique index. Added `await User.init()` in `server/src/server.js` after `connectDB()`.
- **Numeric `JWT_EXPIRES_IN` mismatch (`/review`):** `jsonwebtoken` treats numeric strings like `"3600"` as milliseconds, while cookie `maxAge` parsing treated them as seconds. Normalized numeric strings to numbers in `server/src/config/env.js`.
- **Malformed JWT `sub` returning `500` (`/review`):** Added `mongoose.isValidObjectId(userId)` in `server/src/middleware/auth.middleware.js` so malformed IDs return `401 UNAUTHORIZED`.
- **Reverse-proxy rate limiting (`/review`):** Enabled `app.set("trust proxy", 1)` in `server/src/app.js` when `NODE_ENV === "production"`.
- **Overbroad `SyntaxError` catch (`/review`):** Narrowed JSON body parse handling in `server/src/middleware/error.middleware.js`.
- **Minor fixes:** Switched `express-rate-limit` to named import `{ rateLimit }`. Split `useAuth.js` from `AuthContext.jsx` and added unmount guard to clear `oxlint` warnings (now 0 warnings, 0 errors).

## Current state

- **Phase 1 is complete and verified:**
  - `node --check` passes on all `server/src/**/*.js`.
  - Client `npm run lint` passes (0 warnings, 0 errors) and `npm run build` succeeds.
  - Integration tests passed for Mongo fail-fast, degraded `503` `/api/health`, `requireRedisClient()` `503`, auth validation (incl. >72 UTF-8 byte emoji password), register `201` + bcrypt cost 10 + cookie attrs, duplicate `409 EMAIL_ALREADY_EXISTS`, `/me` with Redis down, generic `401` login failures, login `200`, logout clear cookie, Socket.IO CORS handshake, `404`, and post-review fixes.
  - Docker container `redis` (`redis:7-alpine`) was started and `GET /api/health` returned `200 ok` with both MongoDB and Redis connected (`PING` → `PONG`).
- **Not yet done:**
  - Manual browser walkthrough of register/login/refresh/logout has not been run yet.
  - `server/.env` was empty during verification; `server/.env` and `client/.env` are currently open in the editor (values not inspected).
  - Git repository is not initialized yet (`git init` not run).
  - Phases 2–5 (`Quiz`, `GameResult`, Socket.IO auth/room/gameplay events, Dockerfiles/Compose) have not started.

## Next session starts with

1. Confirm `server/.env` and `client/.env` are populated (without printing secrets), verify `npm run dev` on server & client, and run a quick manual browser walkthrough of register → dashboard → refresh → logout → login.
2. Start **Phase 2 — Quiz Management** with `/architect` (use `ui-registry.md` for all new quiz UI components).

## Open questions

- When to initialize Git (`git init`) and make the initial Phase 1 commit.
- Deferred minor review items (decide whether to address during Phase 2+ or Phase 5): enforcing minimum `JWT_SECRET` length in production, optional active Redis `PING` on `/api/health`, unref'd safety timeout during graceful shutdown, extracting shared `LoadingScreen` from `ProtectedRoute.jsx`/`PublicOnlyRoute.jsx`, and adding a persistent automated test suite in the repo.

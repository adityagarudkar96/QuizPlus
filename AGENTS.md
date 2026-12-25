# AGENTS.md — QuizPulse Development Instructions

## 1. Project Overview

QuizPulse is a real-time multiplayer quiz platform similar to Kahoot.

The application allows hosts to create quizzes, start multiplayer rooms, invite players using room codes, conduct live quizzes and view leaderboards.

## 2. Mandatory Context Files

Before making changes, read:

- `docs/PROJECT_SPECIFICATION.md`
- `docs/TECH_STACK_AND_ARCHITECTURE.md`
- `docs/DATABASE_AND_REDIS_DESIGN.md`
- `docs/API_AND_SOCKET_CONTRACTS.md`
- `docs/DEVELOPMENT_AND_QUALITY_GUIDELINES.md`
- `PROJECT_PROGRESS.md`, if present.

Follow these documents and the latest user-approved decisions.

## 3. Technology Stack

Frontend:
- React
- Vite
- Tailwind CSS
- React Router
- Axios
- Socket.IO Client

Backend:
- Node.js
- Express
- Socket.IO
- MongoDB with Mongoose
- Redis with ioredis
- JWT and bcrypt

## 4. Important Product Rules

- Maximum 100 players per room.
- No fixed maximum number of quiz questions.
- Each question has exactly four options and one correct answer.
- Host controls the game.
- Correct answer: 100 points.
- Incorrect or unanswered answer: 0 points.
- No speed bonus.
- Each player gets one accepted answer per question.
- Backend controls scoring, timers and game state.
- Players use stable player IDs and session tokens, not socket IDs.
- Equal scores receive equal ranks using competition ranking.

Do not change these rules without user approval.

## 5. Architecture Rules

- Use a modular monolithic backend.
- Keep Express and Socket.IO on the same HTTP server.
- Use MongoDB for persistent data.
- Use Redis for temporary active-game state.
- Keep REST APIs and Socket.IO events separate according to their responsibilities.
- Do not introduce microservices unnecessarily.
- Do not add technologies without approval.

## 6. Development Workflow

For major features:

1. Read the current project context.
2. Use `/architect` to prepare a plan.
3. Wait for user approval.
4. Implement in small tasks.
5. Test the implementation.
6. Use `/review` after meaningful features.
7. Use `/imprint` after UI components.
8. Update `PROJECT_PROGRESS.md`.
9. Use `/remember save` before ending a session.

Use `/recover` when implementation gets stuck or the architecture needs reconsideration.

## 7. Project Progress Tracking

Maintain `PROJECT_PROGRESS.md` as the source of truth for actual implementation status.

Update it after meaningful tasks.

Record:
- Completed features.
- Incomplete features.
- Files created or modified.
- APIs and Socket.IO events implemented.
- Database and Redis changes.
- Tests executed and their actual results.
- Known issues and blockers.
- Next recommended task.

Never claim something is complete without verifying it.

## 8. Coding Standards

- Use clean, modular and readable code.
- Follow consistent naming conventions.
- Separate controllers, services, models, routes and middleware.
- Validate all user inputs.
- Handle errors consistently.
- Never expose secrets in frontend code.
- Never commit `.env` files.
- Avoid unnecessary dependencies and duplicated logic.
- Do not rewrite working code without a reason.

## 9. Security

- Hash passwords with bcrypt.
- Use HTTP-only cookies for authentication.
- Validate JWTs on protected operations.
- Verify host ownership of quizzes and rooms.
- Never trust client-submitted scores or timers.
- Never reveal correct answers before the appropriate reveal event.
- Never broadcast private player session tokens.

## 10. Scope Control

Implement only approved features.

Do not introduce:
- Chat
- Teams
- Payments
- Subscriptions
- AI quiz generation
- Media questions
- Multiple game modes
- Speed-based bonus scoring

Ask for approval before changing major architectural or product decisions.

## 11. Agent Communication

Before implementation, explain the plan when approval is required.

After implementation, report:
- What was built.
- Files created or modified.
- Tests executed and results.
- Remaining problems.
- Next recommended task.

Do not hide errors or claim unverified success.
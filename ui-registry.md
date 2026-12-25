# UI Registry — QuizPulse

Visual consistency reference captured via `/imprint`.
Every new component built in later phases should match these established patterns.

## Baseline — Phase 1 Dark Slate & Indigo Theme

Last updated: 2026-12-25

| Property | Class |
| --- | --- |
| Page background | `bg-slate-950` |
| Surface / Card background | `bg-slate-900` (or `bg-slate-900/90 backdrop-blur` on auth card) |
| Surface border | `border border-slate-800` |
| Surface radius | `rounded-2xl` |
| Text — primary | `text-white` |
| Text — body / secondary | `text-slate-100` / `text-slate-200` / `text-slate-400` |
| Text — muted / helper | `text-slate-500` |
| Input background | `bg-slate-950` |
| Input border | `border border-slate-700` |
| Input radius | `rounded-lg` |
| Primary accent / brand | `bg-indigo-600`, hover `hover:bg-indigo-500`, links `text-indigo-400 hover:text-indigo-300` |
| Error alert | `border border-rose-500/30 bg-rose-500/10 text-rose-200` |

---

### AuthLayout

File: `client/src/layouts/AuthLayout.jsx`
Last updated: 2026-12-25

| Property | Class |
| --- | --- |
| Background | `bg-slate-950` (ambient glow: `bg-indigo-600/20 blur-3xl`) |
| Card background | `bg-slate-900/90 backdrop-blur` |
| Border | `border border-slate-800` |
| Border radius | `rounded-2xl` |
| Text — primary | `text-2xl font-bold tracking-tight text-white` |
| Text — secondary | `text-sm text-slate-400` |
| Spacing | `p-6 sm:p-8` (card), `px-4 py-12` (page), `mb-8` (header) |
| Hover state | none (layout wrapper) |
| Shadow | `shadow-2xl shadow-black/40` (card), `shadow-lg shadow-indigo-600/30` (brand mark) |
| Accent usage | `bg-indigo-600 rounded-2xl text-lg font-bold text-white` (`QP` brand mark) |

**Pattern notes:**
- Centered single-column container for unauthenticated auth forms.
- Subtle radial indigo glow behind the brand mark keeps pages anchored to QuizPulse's identity without clutter.

---

### Auth Forms (LoginPage & RegisterPage)

Files: `client/src/pages/auth/LoginPage.jsx`, `client/src/pages/auth/RegisterPage.jsx`
Last updated: 2026-12-25

| Property | Class |
| --- | --- |
| Input background | `bg-slate-950` |
| Input border | `border border-slate-700` |
| Input radius | `rounded-lg` |
| Input text | `text-sm text-white placeholder-slate-500` |
| Label text | `text-sm font-medium text-slate-200` |
| Helper text | `text-xs text-slate-500` |
| Spacing | `space-y-5` (form), `px-3.5 py-2.5` (input), `mb-1.5` (label) |
| Interactive — input focus | `outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/30` |
| Primary button | `rounded-lg bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white shadow-sm hover:bg-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-400 focus:ring-offset-2 focus:ring-offset-slate-900 disabled:cursor-not-allowed disabled:opacity-60` |
| Error banner | `rounded-lg border border-rose-500/30 bg-rose-500/10 px-4 py-3 text-sm text-rose-200` |
| Accent usage | Inline nav links: `font-medium text-indigo-400 hover:text-indigo-300` |

**Pattern notes:**
- Always pair `<label htmlFor="...">` with matching input `id` and render inline errors with `role="alert"`.
- Disable submit buttons with `disabled:opacity-60` and show a concise pending label (`Signing in...`, `Creating account...`).
- Reuse these exact input, button, and error-banner classes in Phase 2 quiz creation/editing forms.

---

### DashboardPage (Host Shell & Cards)

File: `client/src/pages/host/DashboardPage.jsx`
Last updated: 2026-12-25

| Property | Class |
| --- | --- |
| Page background | `bg-slate-950 text-slate-100` |
| Header background | `bg-slate-900/80 backdrop-blur` |
| Header border | `border-b border-slate-800` |
| Primary card background | `bg-slate-900` |
| Placeholder card background | `bg-slate-900/50` |
| Border | `border border-slate-800` (placeholder: `border border-dashed border-slate-800`) |
| Border radius | `rounded-2xl` (cards), `rounded-xl` (header brand mark), `rounded-lg` (secondary button), `rounded-full` (status badge) |
| Text — primary | `text-2xl font-bold tracking-tight text-white sm:text-3xl` (hero), `text-lg font-semibold text-white` (cards) |
| Text — secondary | `text-sm text-slate-400` |
| Spacing | `px-4 py-4 sm:px-6` (header), `px-4 py-10 sm:px-6` (main), `p-6 sm:p-8` (hero card), `p-6` (feature cards) |
| Secondary button | `rounded-lg border border-slate-700 bg-slate-800 px-3.5 py-2 text-sm font-medium text-slate-200 hover:border-slate-600 hover:bg-slate-700 disabled:cursor-not-allowed disabled:opacity-60` |
| Shadow | none |
| Accent usage | Eyebrow label: `text-xs font-semibold uppercase tracking-wider text-indigo-400`; active badge: `rounded-full border border-indigo-500/30 bg-indigo-500/10 px-2.5 py-0.5 text-xs font-medium text-indigo-300`; neutral badge: `rounded-full border border-slate-700 bg-slate-800 px-2.5 py-0.5 text-xs font-medium text-slate-300` |

**Pattern notes:**
- Brand mark in the header (`h-9 w-9 rounded-xl`) is a smaller companion to the auth brand mark (`h-12 w-12 rounded-2xl`), both using `bg-indigo-600 text-white font-bold` (`QP`).
- Phase 2 quiz cards should replace the `border-dashed bg-slate-900/50` placeholder style with solid `border-slate-800 bg-slate-900`.

---

### Route Guard Loaders (ProtectedRoute & PublicOnlyRoute)

Files: `client/src/components/common/ProtectedRoute.jsx`, `client/src/components/common/PublicOnlyRoute.jsx`
Last updated: 2026-12-25

| Property | Class |
| --- | --- |
| Background | `bg-slate-950` |
| Text — primary | `text-sm text-slate-300` |
| Border / Spinner | `h-4 w-4 animate-spin rounded-full border-2 border-indigo-400 border-t-transparent` |
| Border radius | `rounded-full` (spinner) |
| Spacing | `gap-3` |
| Hover state | none |
| Shadow | none |
| Accent usage | `border-indigo-400` spinner ring |

**Pattern notes:**
- Shared `LoadingScreen` component (`client/src/components/common/LoadingScreen.jsx`) is now reused by both `ProtectedRoute.jsx` and `PublicOnlyRoute.jsx`.

---

## Phase 2 — Quiz Management Components

### HostLayout

File: `client/src/layouts/HostLayout.jsx`
Last updated: 2026-12-25

| Property | Class |
| --- | --- |
| Page background | `bg-slate-950 text-slate-100` |
| Header background | `bg-slate-900/80 backdrop-blur border-b border-slate-800` |
| Brand mark | `h-9 w-9 rounded-xl bg-indigo-600 text-sm font-bold text-white shadow-sm shadow-indigo-600/30` (`QP`, linked to `/dashboard`) |
| Main container | `mx-auto max-w-6xl px-4 py-10 sm:px-6` |
| Secondary button (Log out) | `rounded-lg border border-slate-700 bg-slate-800 px-3.5 py-2 text-sm font-medium text-slate-200 hover:border-slate-600 hover:bg-slate-700` |

**Pattern notes:**
- Wraps all authenticated host screens (`DashboardPage`, `QuizEditorPage`) with a dynamic `subtitle` prop beneath `QuizPulse`.

---

### QuizCard

File: `client/src/components/quiz/QuizCard.jsx`
Last updated: 2026-12-25

| Property | Class |
| --- | --- |
| Surface / Card | `flex flex-col justify-between rounded-2xl border border-slate-800 bg-slate-900 p-6 transition hover:border-slate-700` |
| Title | `line-clamp-2 text-lg font-semibold text-white` |
| Description | `mt-2 line-clamp-2 text-sm text-slate-400` |
| Meta line | `text-xs text-slate-500` |
| Draft badge (`0` questions) | `rounded-full border border-amber-500/30 bg-amber-500/10 px-2.5 py-0.5 text-xs font-medium text-amber-300` |
| Ready badge (≥ `1` question) | `rounded-full border border-indigo-500/30 bg-indigo-500/10 px-2.5 py-0.5 text-xs font-medium text-indigo-300` |
| Actions row | `mt-5 flex items-center gap-2 border-t border-slate-800 pt-4` |
| Destructive outline button | `rounded-lg border border-rose-500/30 bg-rose-500/10 px-3.5 py-2 text-sm font-medium text-rose-200 hover:border-rose-500/50 hover:bg-rose-500/20` |

---

### QuestionCard & QuizEditorPage

Files: `client/src/components/quiz/QuestionCard.jsx`, `client/src/pages/host/QuizEditorPage.jsx`
Last updated: 2026-12-25

| Property | Class |
| --- | --- |
| Question index chip | `h-7 w-7 rounded-lg bg-indigo-600/20 text-xs font-semibold text-indigo-300` |
| Option tile (default) | `rounded-lg border border-slate-700 bg-slate-950 p-2` |
| Option tile (correct selected) | `rounded-lg border border-indigo-500/60 bg-indigo-500/10 p-2` |
| Radio accent | `h-4 w-4 cursor-pointer accent-indigo-500` |
| Add question button | `rounded-lg border border-indigo-500/40 bg-indigo-500/10 px-4 py-2 text-sm font-medium text-indigo-300 hover:border-indigo-400 hover:bg-indigo-500/20` |
| Success status banner | `rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-4 py-3 text-sm text-emerald-200` |

**Pattern notes:**
- `QuizEditorPage` uses an inner `QuizEditorForm` keyed by `quizId || "new"` so navigating between edit and create cleanly resets form state without synchronous `setState` in `useEffect`.
- Displays character counters (`text-xs text-slate-500`) for `title`, `description`, and `questionText`.

---

### DeleteQuizModal

File: `client/src/components/quiz/DeleteQuizModal.jsx`
Last updated: 2026-12-25

| Property | Class |
| --- | --- |
| Backdrop | `fixed inset-0 z-50 flex items-center justify-center bg-slate-950/80 px-4 backdrop-blur-sm` |
| Dialog card | `w-full max-w-md rounded-2xl border border-slate-800 bg-slate-900 p-6 shadow-2xl shadow-black/50` |
| Destructive primary button | `rounded-lg bg-rose-600 px-4 py-2 text-sm font-semibold text-white hover:bg-rose-500 focus:ring-2 focus:ring-rose-400 focus:ring-offset-2 focus:ring-offset-slate-900` |

**Pattern notes:**
- Always uses `role="dialog"`, `aria-modal="true"`, and `aria-labelledby` with inline `role="alert"` error feedback when deletion fails (e.g., future `409 QUIZ_IN_ACTIVE_GAME`).

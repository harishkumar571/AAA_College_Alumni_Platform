# AAA College Alumni Platform — Comprehensive Project Analysis & Development Plan

**Analysis Date:** 2026-12-20
**Repository Path:** `C:\Users\alaga\AAA_College_Alumini_Platform`
**Target Environment:** Windows 11 (local native execution without Docker), Node.js 24.20.0 (workspace targets Node 22+), React 19, Vite 8, Express 5, PostgreSQL 17 (port `5433`), Prisma `6.19.3`

> **Evidence & Verification Boundary:**
> Every finding in this document distinguishes between **Source Code Inspection** (reading files directly in this repository) and **Verified Checks** (read-only commands executed during this analysis). No application source code, environment files, Prisma migrations, database records, or Cloudinary assets were modified.
>
> **Checks executed during this session:**
> - `npm --workspace backend test` → **Passed** (2/2 unit tests in `backend/tests/imageSignature.test.js`)
> - `npm --workspace backend run db:validate` → **Passed** (`backend/prisma/schema.prisma` valid)
> - `npm run lint` → **Passed** (ESLint on `frontend/`, 0 errors)
> - `npm --workspace backend run cloudinary:check` → **Passed** (`Cloudinary connection verified`)
> - `npm --workspace backend run cloudinary:upload-smoke` → **Failed (HTTP 403)** (`Request forbidden due to missing permissions (actions=["create"])`)
> - `npm audit --json` → **5 high-severity advisories** (1 direct runtime: `zod`; 4 dev-only via `prisma`)
> - Full end-to-end browser UI / authenticated API integration tests against PostgreSQL were **not** executed in this read-only review; interactive flows are marked accordingly where runtime behavior was not directly exercised.

---

## 1. Executive Summary

The **AAA College Alumni Platform** (currently branded in UI strings as **"Northstar Alumni"**) is an early-to-mid-stage monorepo full-stack web application built with **React 19 + Vite 8 + Tailwind CSS 4** on the frontend and **Node.js + Express 5 + Prisma 6 + PostgreSQL** on the backend.

### Current Strengths
- **Solid security & auth foundation:** Cookie-based JWT access/refresh sessions (`HttpOnly`, `SameSite=Strict`), SHA-256 hashed refresh sessions in `AuthSession` with token rotation and revocation, `bcrypt` (cost 12) password hashing, double-submit CSRF cookie/header checks (`requireCsrf`), `helmet`, strict CORS, Zod request validation, and magic-byte image signature verification (`detectImageType`).
- **Well-structured relational schema:** 16 normalized PostgreSQL models covering users, posts, comments, likes, saved posts, student publishing permissions, media, notifications, directed connections, events, event registrations, jobs/internships, mentorship requests, direct messages, moderation reports, and auth sessions.
- **Clean public & core authenticated skeleton:** Public landing, About, Alumni Directory, Events, Jobs, Login/Join, Forgot Password info, Community Feed (`DashboardPage`), Profile (`ProfilePage`), Saved Posts, Mentorship, Messages, Notifications, and Staff/Admin Moderation (`AdminPage`) routes exist.

### Critical Gaps & Issues Discovered
1. **Broken Post Like Endpoint (`500` on first like):** `toggleLike` in `backend/src/controllers/posts.controller.js` omits `authorId` in its `prisma.post.findUnique` `select`, causing `prisma.notification.create` to fail with a missing `recipientId` validation error after the `Like` row has already been written.
2. **Cloudinary Upload Permission Block (Deferred per instructions):** `cloudinary:check` (`api.ping()`) and `api.resources()` succeed, while `cloudinary:upload-smoke` (`POST /v1_1/<cloud_name>/image/upload`) returns `403 Forbidden: Request forbidden due to missing permissions (actions=["create"])`. Note: `cloudinary@2.12.0`'s `uploader.js` omits `403` from its parsed JSON error status list and throws a generic `UnexpectedResponse`.
3. **Disconnected Features Between Backend and Frontend:**
   - **Media in posts:** `POST /api/media/images` exists (and is missing `requireCsrf`!), `Media` has `postId`, and `PostCard` renders `post.media`, **but** `POST /api/posts` has no `mediaId`/`mediaIds` support and `DashboardPage` has no image upload or category selector in the composer.
   - **Opportunities (Events & Jobs):** Backend has `POST /api/events`, `POST /api/events/:eventId/registrations`, `POST /api/jobs`, and `PATCH /api/jobs/:jobId/close`, **but** the frontend has **zero UI** to create events/jobs, register for events in-app, or close listings.
   - **Connections UI missing & broken notification link:** Backend has connection request/accept/reject endpoints, **but** there is no `/network` or `/connections` page, `DashboardPage` hardcodes `0 connections`, and clicking a `CONNECTION_REQUEST` notification routes to `/mentorship` instead of the requester's profile or a connections page.
   - **Account Settings & Password Reset:** No password-change, account settings, or email reset flow exists.
4. **UI/UX & Typography Deficiencies:**
   - Stylesheets use unusually tiny font sizes (`8px`–`12px`) for post metadata, comments, badges, buttons, and body text (`frontend/src/styles/application.css` and `landing.css`).
   - Native `window.prompt()` and `window.confirm()` dialogs are used despite an accessible `<Modal>` component already existing in `frontend/src/components/ui/Modal.jsx`.
   - Placeholder branding (`Northstar Alumni`, `alumni@college.edu`, sample testimonials) remains across pages.

---

## 2. Project Architecture

### 2.1 System Architecture

The application follows a decoupled **SPA + REST API** architecture using npm workspaces (`frontend` and `backend`):

- **Frontend (`frontend/`):** React 19 single-page application bundled by Vite 8. Uses `React Router v7` for client-side routing, React Context (`AuthContext`, `ThemeContext`) for global session/theme state, and an Axios client (`frontend/src/services/api.js`) configured with `withCredentials: true`, automatic CSRF header injection (`X-CSRF-Token`), and automatic single-flight `401` token refresh (`POST /api/auth/refresh`).
- **Backend (`backend/`):** Express 5 ES module REST API mounted under `/api`. Applies `helmet()`, `cors({ origin: env.FRONTEND_URL, credentials: true })`, `express.json({ limit: '1mb' })`, and `cookieParser()`. Controllers call Prisma Client directly (no separate repository layer; `services/` is currently used only for Cloudinary and media persistence).
- **Database (`PostgreSQL 17` + `Prisma 6.19.3`):** Relational persistence with UUID primary keys, explicit foreign-key cascades, and versioned SQL migrations (`backend/prisma/migrations/`).
- **Media Storage (`Cloudinary`):** Images uploaded via `multer` (in-memory buffer, max 5 MB) are validated by MIME type + binary magic bytes (`backend/src/utils/imageSignature.js`) and streamed to Cloudinary (`backend/src/services/cloudinary.service.js`), with metadata stored in the `Media` table.

### 2.2 Application Data Flow

1. **Bootstrap & Session Hydration:**
   - On app load (`AuthProvider` in `frontend/src/context/AuthContext.jsx`), the frontend unconditionally calls `GET /api/auth/csrf` followed by `POST /api/auth/refresh`.
   - If a valid `refreshToken` cookie exists, the backend rotates the refresh token in `AuthSession`, sets new `accessToken` (1h) and `refreshToken` (7d) `HttpOnly` cookies plus a readable `csrfToken` cookie, and returns `{ user }`.
   - If unauthenticated, `POST /api/auth/refresh` returns `401` and `user` becomes `null`.
2. **Public Browsing:**
   - `HomePage`, `AboutPage`, and `DirectoryPage` (`/alumni`, `/events`, `/jobs`) call `/api/public/*` endpoints without requiring authentication.
3. **Authenticated Mutations:**
   - State-changing requests read `csrfToken` from `document.cookie` and attach `X-CSRF-Token` via Axios interceptor (`frontend/src/services/api.js`).
   - Express verifies `accessToken` JWT (`authenticate`), checks CSRF double-submit token (`requireCsrf`), validates `body`/`params`/`query` with Zod (`validate`), enforces role/verification rules (`authorize` or controller checks), executes Prisma queries, and returns JSON or passes errors to `errorHandler`.
4. **401 Token Refresh Retry:**
   - Any non-auth API call returning `401` triggers a shared `refreshPromise` (`POST /api/auth/refresh`) and retries the original request once.

---

## 3. Repository Structure

```text
C:\Users\alaga\AAA_College_Alumini_Platform\
├── .dockerignore
├── .env.example                     # Root Docker Compose template (BACKEND_TARGET unused)
├── .gitignore
├── docker-compose.yml               # Backend-only container; expects host PostgreSQL
├── package.json                     # npm workspaces: ["frontend", "backend"]
├── package-lock.json                # Modified in working tree (git status: M package-lock.json)
├── README.md                        # Extensive project documentation
├── docs/
│   └── phase-2-architecture-review.md  # Earlier Phase 2 review (predates migration 2 & 3)
├── backend/
│   ├── .dockerignore
│   ├── .env                         # Local ignored env (verified present; secrets not exposed)
│   ├── .env.example                 # Safe backend env template
│   ├── Dockerfile                   # Multi-stage Node 22 build/runtime image
│   ├── package.json
│   ├── prisma/
│   │   ├── schema.prisma            # 16 models, 9 enums
│   │   └── migrations/
│   │       ├── migration_lock.toml
│   │       ├── 20261219072420_init/migration.sql
│   │       ├── 20261219104759_platform_foundation/migration.sql
│   │       └── 20261219110815_platform_features/migration.sql
│   ├── scripts/
│   │   ├── check-cloudinary.js      # Calls verifyCloudinaryConnection()
│   │   └── smoke-cloudinary-upload.js # Uploads & cleans up 1x1 PNG
│   ├── tests/
│   │   └── imageSignature.test.js   # Only automated test file (2 unit tests)
│   └── src/
│       ├── app.js                   # Express middleware & /api/* route mounts
│       ├── server.js                # HTTP listener + SIGINT/SIGTERM graceful shutdown
│       ├── config/
│       │   ├── cloudinary.js        # cloudinary.v2 config
│       │   ├── database.js          # Singleton PrismaClient
│       │   └── env.js               # dotenv/config + Zod env validation
│       ├── controllers/             # 9 controllers (admin, auth, media, network, notifications, opportunities, posts, profile, public)
│       ├── middleware/              # auth, csrf, errorHandler, imageUpload, rateLimit, validate
│       ├── routes/                  # 10 route modules
│       ├── services/                # cloudinary.service.js, media.service.js
│       └── utils/                   # AppError.js, imageSignature.js, password.js, tokens.js
└── frontend/
    ├── .env                         # Local ignored env
    ├── .env.example                 # VITE_API_URL=http://localhost:5000/api
    ├── .gitignore
    ├── eslint.config.js             # ESLint 10 flat config (js, react-hooks, react-refresh)
    ├── index.html                   # Title: "College Alumni Network"
    ├── package.json
    ├── package-lock.json            # Duplicate workspace lockfile (in addition to root lockfile)
    ├── README.md                    # Default Vite template README
    ├── vite.config.js               # Vite 8 + React + Tailwind v4 plugin + devtools(serve)
    └── src/
        ├── App.jsx                  # ThemeProvider, AuthProvider, BrowserRouter, Toaster
        ├── App.css                  # Unused Vite template CSS
        ├── index.css                # Tailwind v4 import + CSS custom properties (light/dark) + base tokens
        ├── main.jsx                 # React 19 createRoot + ErrorBoundary + global CSS imports
        ├── assets/                  # Unused Vite template assets (hero.png, react.svg, vite.svg)
        ├── components/
        │   ├── ErrorBoundary.jsx    # Class error boundary with dev stack trace
        │   ├── feed/PostCard.jsx    # Post card, likes/comments/save/share/report/delete
        │   ├── navigation/PrimaryNavigation.jsx # Sticky header, notification badge, theme toggle, mobile drawer
        │   └── ui/                  # Avatar, Badge, Button, Card, EmptyState, Input, Modal (unused), Skeleton, ToastViewport (unused)
        ├── context/                 # auth-context.js, AuthContext.jsx, theme-context.js, ThemeContext.jsx
        ├── hooks/                   # useAuth.js, useReveal.js, useTheme.js
        ├── layouts/MainLayout.jsx   # PrimaryNavigation + <Outlet />
        ├── pages/                   # 11 page components
        ├── routes/AppRoutes.jsx     # Route table + ProtectedRoute / RequireAuth wrappers
        ├── services/                # api.js (Axios + CSRF + refresh), mediaApi.js (unused)
        └── styles/                  # components.css, landing.css, application.css
```

---

## 4. Frontend Page Inventory

Defined in `frontend/src/routes/AppRoutes.jsx` inside `MainLayout`:

| Route | Component | Access | Purpose | Status | Key Gaps / Evidence |
| --- | --- | --- | --- | --- | --- |
| `/` | `HomePage` | Public | Marketing landing page, live `/public/stats`, features, steps, sample quotes, FAQ, footer | **Implemented** | Uses `"Northstar Alumni"` branding, sample quotes, and `mailto:alumni@college.edu` (`HomePage.jsx:68-94`). |
| `/about` | `AboutPage` | Public | Community overview & join CTA | **Implemented** | Static copy (`AboutPage.jsx:1-8`). |
| `/alumni` | `DirectoryPage kind="alumni"` | Public | Paginated verified alumni search (name, role, company, location) | **Partially implemented** | Missing department & graduationYear filter UI even though `GET /api/public/alumni` supports both (`public.controller.js:18-19`, `DirectoryPage.jsx:48`). |
| `/events` | `DirectoryPage kind="events"` | Public | Paginated upcoming published events list | **Partially implemented** | No search input, no in-app registration button (`POST /events/:id/registrations`), no event creation UI (`DirectoryPage.jsx:57`). |
| `/jobs` | `DirectoryPage kind="jobs"` | Public | Paginated published jobs/internships search | **Partially implemented** | No filter for jobs vs internships (`isInternship`), no job creation UI, no close-job UI (`DirectoryPage.jsx:57`). |
| `/login` | `AuthPage mode="login"` | Public (redirects if authed) | Email/password login | **Implemented** | `navigate(location.state?.from?.pathname || '/dashboard')` drops query string (`location.state?.from?.search`, `AuthPage.jsx:39`). |
| `/join` | `AuthPage mode="register"` | Public (redirects if authed) | Student / Alumni registration + password strength meter | **Implemented** | Only Student and Alumni roles selectable (intentional). Redirect drops query string on return. |
| `/forgot-password` | `ForgotPasswordPage` | Public | Informational recovery page | **Partially implemented** | Static placeholder telling users to email `alumni@college.edu`; no token/email recovery (`ForgotPasswordPage.jsx:6`). |
| `/dashboard` | `DashboardPage` (via `ProtectedRoute`) | Authenticated | 3-column LinkedIn-like feed, profile summary, post composer / permission request, upcoming events/jobs sidebars | **Partially implemented** | Hardcodes `0 connections` (`line 73`); composer hardcodes `category: 'NORMAL'` with no title, category picker, or image upload (`line 55`); liking posts triggers backend `500` bug. |
| `/profile/:userId` | `ProfilePage` (via `RequireAuth`) | Authenticated | View & edit profile, upload avatar, connect, accept/decline connection, message, ask to mentor | **Partially implemented** | `connect()` does not update UI relationship state (`line 51`); cover photo upload/edit missing; `uploadPhoto` fails on Cloudinary 403; uses `window.prompt()` for mentorship (`line 60`). |
| `/saved` | `SavedPostsPage` (via `RequireAuth`) | Authenticated | List user's saved posts using `PostCard` | **Implemented** | Unsaving a post on `/saved` toggles button state but does not remove the card from the list until reload (`PostCard.jsx:27-32`). |
| `/messages` | `MessagesPage` (via `RequireAuth`) | Authenticated | Two-pane conversation list & message thread (10s polling) | **Partially implemented** | No "New message" picker for accepted connections with 0 messages; polling `useEffect` resets whenever `conversations` updates (`MessagesPage.jsx:40-48`). |
| `/mentorship` | `MentorshipPage` (via `RequireAuth`) | Authenticated | Search verified alumni mentors, send mentorship requests, accept/decline inbound requests | **Partially implemented** | Uses `window.prompt()` without checking 10-char min (`line 30`); `requested` `Set` resets on reload instead of checking `requests` state; no `COMPLETED` action. |
| `/admin` | `AdminPage` (via `RequireAuth`) | Authenticated (UI checks `STAFF`/`ADMIN`) | Metrics cards, alumni verification, student publishing approvals, content report moderation | **Partially implemented** | Does not use `GET /api/admin/users` (no user search/management), no alumni unverify button in queue, no permission revocation, no job/event moderation. |
| `/notifications` | `NotificationsPage` (via `RequireAuth`) | Authenticated | Notification list, unread indicator, mark read / mark all read | **Partially implemented** | `routeFor()` routes `CONNECTION_REQUEST` to `/mentorship` (`line 11`), breaking connection-request review flow; `ANNOUNCEMENT` notifications have no dedicated view. |
| `*` (Fallback) | `HomePage` | Public | Catch-all route | **Partially implemented** | Renders `HomePage` instead of a 404 Not Found screen (`AppRoutes.jsx:50`). |
| *(Missing)* | — | Authenticated | Connections / Network management page (`/network`) | **Missing** | Backend endpoints exist (`GET /api/network/connections`, etc.), no frontend route/page exists. |
| *(Missing)* | — | Authenticated | Account settings & security page (`/settings`) | **Missing** | No route, page, or backend endpoint for changing password, email, or session management. |
| *(Missing)* | — | Authenticated | Opportunity management / Event & Job creation modals or pages | **Missing** | Backend `POST /events`, `POST /jobs`, `PATCH /jobs/:id/close`, `POST /events/:id/registrations` have no UI. |

---

## 5. Backend API Inventory

All routes are mounted in `backend/src/app.js` under `/api`.

### 5.1 Health & Public Endpoints

| Method & Path | Middleware | Controller | Status | Notes |
| --- | --- | --- | --- | --- |
| `GET /api/health` | — | `health.routes.js` | **Implemented** | Runs `prisma.$queryRaw\`SELECT 1\``; returns `200` or `503`. |
| `GET /api/health/cloudinary` | — | `health.routes.js` | **Implemented** | Calls `verifyCloudinaryConnection()` (`api.ping()`). |
| `GET /api/public/stats` | — | `public.controller.js:getPublicStats` | **Implemented** | Counts verified alumni, open published jobs, upcoming published events. |
| `GET /api/public/alumni` | — | `public.controller.js:listPublicAlumni` | **Implemented** | Paginated (`page`, `limit`), filters by `search`, `department`, `graduationYear`. |
| `GET /api/public/events` | — | `public.controller.js:listPublicEvents` | **Implemented** | Paginated upcoming `PUBLISHED` events (`startsAt >= now`). |
| `GET /api/public/jobs` | — | `public.controller.js:listPublicJobs` | **Implemented** | Paginated open `PUBLISHED` jobs/internships with `search`. |

### 5.2 Authentication Endpoints (`/api/auth`)

| Method & Path | Middleware | Controller | Status | Notes |
| --- | --- | --- | --- | --- |
| `GET /api/auth/csrf` | — | `auth.controller.js:csrfToken` | **Implemented** | Issues non-HttpOnly `csrfToken` cookie (`204`). |
| `POST /api/auth/register` | `authLimiter`, `requireCsrf`, `validate` | `auth.controller.js:register` | **Implemented** | `STUDENT` or `ALUMNI` only; bcrypt(12); creates `AuthSession`. |
| `POST /api/auth/login` | `authLimiter`, `requireCsrf`, `validate` | `auth.controller.js:login` | **Implemented** | Verifies password, creates `AuthSession`, sets cookies. |
| `POST /api/auth/refresh` | `requireCsrf` | `auth.controller.js:refresh` | **Implemented** | Verifies refresh JWT + `AuthSession.tokenHash`, rotates refresh token. |
| `POST /api/auth/logout` | `requireCsrf` | `auth.controller.js:logout` | **Implemented** | Revokes `AuthSession` if valid token present, clears cookies. |
| `GET /api/auth/me` | `authenticate` | `auth.controller.js:currentUser` | **Implemented** | Returns safe user projection. |

### 5.3 Posts, Permissions & Moderation Endpoints (`/api/posts`)

| Method & Path | Middleware | Controller | Status | Notes |
| --- | --- | --- | --- | --- |
| `GET /api/posts` | `authenticate` | `posts.controller.js:listPosts` | **Partially implemented** | Unvalidated `req.query.category` crashes with `500` on invalid enum value (`line 13`); fetches all likes instead of filtering by `userId`. |
| `GET /api/posts/saved` | `authenticate` | `posts.controller.js:listSavedPosts` | **Implemented** | Returns up to 50 saved posts (note: returns moderated posts if saved earlier). |
| `POST /api/posts` | `authenticate`, `requireCsrf`, `validate` | `posts.controller.js:createPost` | **Partially implemented** | Enforces student `canPublish` & alumni `alumniVerified`, but lacks `mediaIds` attachment and omits `savedByMe` in response. |
| `POST /api/posts/:postId/comments` | `authenticate`, `requireCsrf`, `validate` | `posts.controller.js:addComment` | **Implemented** | Creates comment & `POST_INTERACTION` notification. |
| `GET /api/posts/:postId/comments` | `authenticate`, `validate` | `posts.controller.js:listComments` | **Implemented** | Lists up to 100 comments on non-moderated post. |
| `POST /api/posts/:postId/likes` | `authenticate`, `requireCsrf`, `validate` | `posts.controller.js:toggleLike` | **Broken** | Missing `authorId` in `post` `select` (`line 53`) causes `notification.create` (`recipientId: undefined`) to throw `500` after creating the `Like` record. |
| `POST /api/posts/:postId/save` | `authenticate`, `requireCsrf`, `validate` | `posts.controller.js:toggleSave` | **Implemented** | Toggles `SavedPost`. |
| `POST /api/posts/:postId/reports` | `authenticate`, `requireCsrf`, `validate` | `posts.controller.js:reportPost` | **Implemented** | Creates `Report` (`OPEN`). |
| `DELETE /api/posts/:postId` | `authenticate`, `requireCsrf`, `validate` | `posts.controller.js:deletePost` | **Implemented** | Author or `STAFF`/`ADMIN` only. |
| `POST /api/posts/permissions` | `authenticate`, `requireCsrf`, `validate` | `posts.controller.js:createPermissionRequest` | **Partially implemented** | Does not restrict to `role === 'STUDENT'`; notifies all `STAFF`/`ADMIN`. |
| `PATCH /api/posts/permissions/:requestId/review` | `authenticate`, `requireCsrf`, `authorize('STAFF','ADMIN')`, `validate` | `posts.controller.js:reviewPermissionRequest` | **Implemented** | Approves/rejects `PENDING` request and updates `user.canPublish`. (`REVOKED` status has no endpoint.) |
| `PATCH /api/posts/reports/:reportId/review` | `authenticate`, `requireCsrf`, `authorize('STAFF','ADMIN')`, `validate` | `posts.controller.js:reviewReport` | **Implemented** | Updates report status; sets `post.isModerated = true` on `RESOLVED`. |

### 5.4 Profiles, Opportunities, Network, Notifications, Media & Admin

| Method & Path | Middleware | Controller | Status | Notes |
| --- | --- | --- | --- | --- |
| `GET /api/profiles/:userId` | `authenticate`, `validate` | `profile.controller.js:getProfile` | **Implemented** | Hides unverified alumni profiles from other users (`404`). |
| `PATCH /api/profiles/me` | `authenticate`, `requireCsrf`, `validate` | `profile.controller.js:updateProfile` | **Partially implemented** | `.strict()` Zod schema; however, `website`/`profileImageUrl`/`coverImageUrl` allow non-HTTP(S) URL schemes (`z.string().url()`). |
| `POST /api/events` | `authenticate`, `requireCsrf`, `validate` | `opportunities.controller.js:createEvent` | **Partially implemented** | Enforces publisher rules; no `endsAt >= startsAt` check; no `http/https` URL check; no `GET/PATCH/DELETE` authenticated routes. |
| `POST /api/events/:eventId/registrations` | `authenticate`, `requireCsrf`, `validate` | `opportunities.controller.js:registerForEvent` | **Implemented** | Upserts `EventRegistration` for upcoming `PUBLISHED` events (no unregister route). |
| `POST /api/jobs` | `authenticate`, `requireCsrf`, `validate` | `opportunities.controller.js:createJob` | **Partially implemented** | Enforces publisher rules; no `http/https` check on `applicationUrl`; no `GET/PATCH/DELETE` authenticated routes. |
| `PATCH /api/jobs/:jobId/close` | `authenticate`, `requireCsrf`, `validate` | `opportunities.controller.js:closeJob` | **Implemented** | Creator or `STAFF`/`ADMIN` sets `status: 'CLOSED'`. |
| `GET /api/network/connections` | `authenticate` | `network.controller.js:listConnections` | **Implemented** | Filters `PENDING`, `ACCEPTED`, `REJECTED` (limit 100). |
| `POST /api/network/connections/:userId` | `authenticate`, `requireCsrf`, `validate` | `network.controller.js:requestConnection` | **Partially implemented** | If A→B was `REJECTED` and B sends to A, creates a second reverse `Connection` row (`line 22-24`). |
| `PATCH /api/network/connections/:requestId/respond` | `authenticate`, `requireCsrf`, `validate` | `network.controller.js:respondToConnection` | **Implemented** | Recipient accepts/rejects `PENDING` request and notifies sender. |
| `GET /api/network/mentors` | `authenticate` | `network.controller.js:listMentors` | **Implemented** | Lists up to 40 verified alumni (all verified alumni are treated as mentors; no `isMentor` opt-in field). |
| `GET /api/network/mentorships` | `authenticate` | `network.controller.js:listMentorshipRequests` | **Implemented** | Lists user's sent/received mentorship requests. |
| `POST /api/network/mentorships/:userId` | `authenticate`, `requireCsrf`, `validate` | `network.controller.js:requestMentorship` | **Implemented** | Requires verified alumni target and 10–2000 char message. |
| `PATCH /api/network/mentorships/:requestId/respond` | `authenticate`, `requireCsrf`, `validate` | `network.controller.js:respondToMentorship` | **Implemented** | Mentor accepts/rejects `PENDING` request. (`COMPLETED` status has no endpoint.) |
| `GET /api/network/conversations` | `authenticate` | `network.controller.js:listConversations` | **Implemented** | Reads last 500 messages and groups by peer in JS. |
| `GET /api/network/conversations/:userId` | `authenticate`, `validate` | `network.controller.js:listMessages` | **Implemented** | Requires `ACCEPTED` connection; marks inbound messages read; returns up to 200 messages. |
| `POST /api/network/messages` | `authenticate`, `requireCsrf`, `validate` | `network.controller.js:sendMessage` | **Implemented** | Requires `ACCEPTED` connection; creates `Message` + `Notification`. |
| `GET /api/notifications` | `authenticate` | `notifications.controller.js:listNotifications` | **Implemented** | Paginated list + total `unread` count. |
| `PATCH /api/notifications/read-all` | `authenticate`, `requireCsrf` | `notifications.controller.js:markAllNotificationsRead` | **Implemented** | Marks all unread notifications read. |
| `PATCH /api/notifications/:notificationId/read` | `authenticate`, `requireCsrf`, `validate` | `notifications.controller.js:markNotificationRead` | **Implemented** | Marks single notification read for current user. |
| `POST /api/media/images` | `authenticate`, `imageUpload.single('image')` | `media.controller.js:uploadImage` → `media.service.js` | **Broken / Security Gap** | **Missing `requireCsrf`**. Validates magic bytes (`JPEG/PNG/GIF/WebP <= 5MB`) and calls `uploadImageBuffer()`, which currently fails with **Cloudinary HTTP 403** (`actions=["create"]`). |
| `GET /api/admin/metrics` | `authenticate`, `authorize('STAFF','ADMIN')` | `admin.controller.js:platformMetrics` | **Implemented** | Returns counts for students, verified alumni, staff+admin, active posts, open reports, pending permissions. |
| `GET /api/admin/users` | `authenticate`, `authorize('STAFF','ADMIN')` | `admin.controller.js:listUsers` | **Implemented** | Paginated user listing with `role` and `search` filters (no frontend caller). |
| `GET /api/admin/moderation/queue` | `authenticate`, `authorize('STAFF','ADMIN')` | `admin.controller.js:listAdminQueue` | **Implemented** | Returns unverified alumni, pending permission requests, and open/reviewing reports (up to 100 each). |
| `PATCH /api/admin/alumni/:userId/verification` | `authenticate`, `authorize('STAFF','ADMIN')`, `requireCsrf`, `validate` | `admin.controller.js:verifyAlumni` | **Implemented** | Sets `alumniVerified` boolean and notifies user. |

---

## 6. Database Model Analysis

Analyzed from `backend/prisma/schema.prisma` (validated cleanly via `prisma validate`).

### 6.1 Applied Migration History (Untouched)
1. `20261219072420_init`: Initial core tables (`User`, `Post`, `Comment`, `Like`, `SavedPost`, `PermissionRequest`, `Media`, `Notification`) and base enums.
2. `20261219104759_platform_foundation`: Added `ADMIN` to `UserRole`; added profile fields to `User` (`alumniVerified`, `bio`, `company`, `coverImageUrl`, `department`, `graduationYear`, `headline`, `jobTitle`, `location`, `profileImageUrl`, `website`); added `Connection`, `Event`, `EventRegistration`, `Job`, `MentorshipRequest`, `Message`, `Report`, `AuthSession`, and indexes.
3. `20261219110815_platform_features`: Added `CONNECTION_REQUEST`, `MENTORSHIP_UPDATE`, `MESSAGE` to `NotificationType`.

### 6.2 Existing Models & Relationships

| Model | Purpose | Key Relations & Constraints |
| --- | --- | --- |
| `User` | Core identity, role (`STUDENT`, `STAFF`, `ALUMNI`, `ADMIN`), `canPublish`, `alumniVerified`, basic profile | Unique `email`; indexes on `(role, alumniVerified, graduationYear)`, `(department, graduationYear)`, `(company)`. |
| `Post` | Community feed entries (`NORMAL`, `JOB`, `INTERNSHIP`, `HACKATHON`, `WEBINAR`, `EVENT`, `MEDIA`) + `isModerated` | Belongs to `User`; has `Comment[]`, `Like[]`, `SavedPost[]`, `Media[]`, `Report[]`. |
| `Comment` | Post discussion replies | Cascade delete on `Post` and `User`. |
| `Like` | Post reaction join | Unique `(postId, userId)`. |
| `SavedPost` | Bookmarked posts join | Unique `(postId, userId)`. |
| `PermissionRequest` | Student request for `canPublish` (`PENDING`, `APPROVED`, `REJECTED`, `REVOKED`) | `student` (cascade), optional `reviewer` (`SetNull`). |
| `Media` | Uploaded media metadata (`url`, `publicId`, `contentType`, `sizeBytes`) | `owner` (cascade), optional `post` (`SetNull`). |
| `Notification` | In-app notifications (`readAt` nullable) | `recipient` (cascade), optional `actor` (`SetNull`). |
| `Connection` | Directed member connection (`PENDING`, `ACCEPTED`, `REJECTED`, `WITHDRAWN`) | Unique `(senderId, recipientId)`. |
| `Event` | Structured event listings (`DRAFT`, `PUBLISHED`, `CLOSED`) | `creator` (cascade), `EventRegistration[]`. |
| `EventRegistration` | Member RSVP to event | Unique `(eventId, userId)`. |
| `Job` | Structured job/internship listings (`isInternship`, `ListingStatus`) | `creator` (cascade). |
| `MentorshipRequest` | Mentee–mentor request (`PENDING`, `ACCEPTED`, `REJECTED`, `COMPLETED`) | Unique `(menteeId, mentorId)`. |
| `Message` | 1-to-1 direct messages (`readAt` nullable) | Indexed on `(senderId, recipientId, createdAt)` and `(recipientId, readAt, createdAt)`. |
| `Report` | Content moderation report (`OPEN`, `REVIEWING`, `RESOLVED`, `DISMISSED`) | `author` (cascade), optional `reviewer`/`post` (`SetNull`). |
| `AuthSession` | Persisted refresh sessions (`tokenHash`, `expiresAt`, `revokedAt`) | Unique `tokenHash`; cascade on `User`. |

### 6.3 Schema Gaps for Planned Features
- **Mentorship opt-in & specialties:** `User` has no `isAvailableForMentorship` / `mentorshipTopics` / `skills` fields (`listMentors` currently exposes *every* verified alumnus).
- **Rich LinkedIn-style profiles:** No structured `Experience` (work history), `Education` (degrees/batches), `Skill` / `SocialLink` fields, or contact privacy flags.
- **Announcements vs Posts:** `NotificationType` has `ANNOUNCEMENT`, and `PostCategory` lacks `ANNOUNCEMENT` and `WORKSHOP` (noted in `docs/phase-2-architecture-review.md`).
- **Moderation & Account Lifecycle:** `User` lacks `isActive` / `suspendedAt` / `emailVerified`; `Post` lacks `moderatedById` and `moderationReason`; `PermissionRequest` has `REVOKED` enum value unused by API.
- **Password Reset:** No `PasswordResetToken` table/columns exist for secure self-service password recovery.
- **Notification Deep-Linking:** `Notification` lacks `entityType` / `entityId` (e.g., `postId`, `connectionId`, `userId`), forcing `NotificationsPage.jsx` to guess routes solely from `NotificationType`.

---

## 7. Role-Based Feature Analysis

> **Role Note:** The prompt references "Teacher" — in this repository's `UserRole` enum (`backend/prisma/schema.prisma`), the college faculty/staff role is **`STAFF`** alongside **`STUDENT`**, **`ALUMNI`**, and **`ADMIN`**.

### 7.1 Student (`UserRole.STUDENT`)
- **Available Webpages:** Public pages (`/`, `/about`, `/alumni`, `/events`, `/jobs`), `/dashboard`, `/profile/:userId`, `/saved`, `/messages`, `/mentorship`, `/notifications`. (Visiting `/admin` shows `"Staff access required"`.)
- **Permissions:** `canPublish` defaults to `false`. Cannot create posts, events, or jobs until `STAFF`/`ADMIN` approves a `PermissionRequest`. Can comment, like (currently broken on backend), save, report, connect, message accepted connections, request mentorship, register for events (API only), and edit own basic profile.
- **Completed:** Registration/login, feed viewing, requesting posting permission, commenting, saving, reporting, mentorship requests, messaging existing conversations, profile viewing/editing (text fields).
- **Partially implemented:** Profile photo upload (blocked by Cloudinary 403), connections (only via profile URL; no connections list), event registration (API exists, no UI button), post liking (backend 500 bug).
- **Missing:** Dedicated Connections/My Network page, account settings/password change, in-app event registration UI, skills/education/experience sections.

### 7.2 Alumni (`UserRole.ALUMNI`)
- **Available Webpages:** Same as Student.
- **Permissions:** `alumniVerified` defaults to `false` on public registration.
  - *While unverified:* Can log in and view feed/notifications/own profile, **but** blocked (`403`) from publishing posts, events, or jobs; hidden (`404`) from other users' `/profiles/:userId`, public directory, connection requests, and mentor listings.
  - *Once verified by Staff/Admin:* Can publish posts, events, and jobs without needing `PermissionRequest`; visible in directory and mentorship; can accept/decline incoming mentorship requests.
- **Completed:** Registration with pending verification badge, feed/comment/save/report, mentor request response UI, messaging, profile editing.
- **Partially implemented:** Publishing jobs/events (API works once verified, no UI forms), posting with images (no composer media UI + Cloudinary 403), post liking (backend 500 bug), profile connections.
- **Missing:** Alumni-specific mentor opt-in toggle, job/event creation & management UI, connections page, account settings.

### 7.3 Teacher / College Staff (`UserRole.STAFF`)
- **Available Webpages:** All authenticated pages **plus** `/admin` (`AdminPage`). Cannot self-register publicly (must be provisioned in DB).
- **Permissions:** Immediate publishing rights on posts, events, and jobs; can delete any post (`deletePost`); can close any job (`closeJob`); can access `/api/admin/*`, review `PermissionRequest`, review `Report` (and hide posts), and verify/unverify `ALUMNI` accounts.
- **Completed:** Staff verification queue (`AdminPage`), student publishing approval/rejection, content report review/hide post, deleting posts, feed/messaging/profile.
- **Partially implemented:** User management (`GET /api/admin/users` exists on backend, no UI in `AdminPage`), alumni unverification (`verify(id, false)` supported by API, not exposed for verified users in UI), announcement publishing (no `ANNOUNCEMENT` post category or broadcast flow).
- **Missing:** UI to post official announcements/events/jobs, UI to revoke student `canPublish`, staff account provisioning/user search UI, event/job moderation.

### 7.4 Administrator (`UserRole.ADMIN`)
- **Available Webpages:** Identical to `STAFF` (`/admin` + all authenticated pages).
- **Permissions:** In code (`authorize('STAFF', 'ADMIN')` across `admin.routes.js`, `posts.routes.js`, `opportunities.controller.js`), `ADMIN` currently has **no extra permissions beyond `STAFF`**.
- **Completed / Partially implemented:** Same as `STAFF`.
- **Missing:** Admin-only capabilities such as provisioning/promoting `STAFF` accounts, suspending/deactivating users, configuring platform settings, viewing audit logs, or managing Cloudinary/system health in-app.

---

## 8. Feature Completion Matrix

| Feature | Frontend Status | Backend Status | Overall Status | Evidence / Notes |
| --- | --- | --- | --- | --- |
| **Landing page** | Implemented | Implemented (`/public/stats`) | **Implemented** | `HomePage.jsx`; uses placeholder `"Northstar Alumni"` & sample quotes. |
| **Registration & login** | Implemented | Implemented | **Implemented** | `AuthPage.jsx`, `auth.controller.js`; HTTP-only cookies + CSRF + `AuthSession`. |
| **Password recovery** | Partially implemented | Missing | **Partially implemented** | `ForgotPasswordPage.jsx` is static `mailto:`; no reset token backend. |
| **User profiles** | Partially implemented | Implemented | **Partially implemented** | `ProfilePage.jsx`, `profile.controller.js`; missing cover upload, experience/education/skills, and immediate connect state refresh. |
| **Home feed** | Implemented | Partially implemented | **Partially implemented** | `DashboardPage.jsx`, `posts.controller.js`; `category` query unvalidated (`500` on bad query); composer lacks title/category/media. |
| **Posts & comments** | Implemented | Partially implemented | **Partially implemented** | `PostCard.jsx`; create/list/delete/comment work; post media attachment not wired. |
| **Post likes** | Implemented | **Broken** | **Broken** | `posts.controller.js:52-63` (`toggleLike` omits `authorId`, causing `500` on `notification.create`). |
| **Saved posts & reports** | Implemented | Implemented | **Implemented** | `SavedPostsPage.jsx`, `PostCard.jsx` (report uses `window.prompt`). |
| **Alumni directory** | Partially implemented | Implemented | **Partially implemented** | `DirectoryPage.jsx` (`kind="alumni"`), `public.controller.js`; missing dept/graduation year filter UI. |
| **Networking & connections** | Missing / Partial | Implemented | **Partially implemented** | No `/network` page; `DashboardPage` hardcodes `0 connections`; profile connect button works via API only. |
| **Mentorship** | Partially implemented | Implemented | **Partially implemented** | `MentorshipPage.jsx`, `network.controller.js`; uses `window.prompt`, transient `Set`, all verified alumni treated as mentors. |
| **Jobs & internships** | Partially implemented | Partially implemented | **Partially implemented** | Public read/search works; `POST /jobs` & `PATCH /jobs/:id/close` have no UI; no `isInternship` filter. |
| **Events & workshops** | Partially implemented | Partially implemented | **Partially implemented** | Public list works; `POST /events` & `POST /events/:id/registrations` have no UI; `WORKSHOP` missing from `PostCategory`. |
| **Announcements** | Missing | Partial enum only | **Missing** | `NotificationType.ANNOUNCEMENT` used only on alumni verification; no announcement composer/feed/banner. |
| **Messaging** | Partially implemented | Implemented (polling) | **Partially implemented** | `MessagesPage.jsx`; 10s polling works for existing threads; no new-conversation picker for accepted connections; no WebSockets. |
| **Notifications** | Partially implemented | Implemented | **Partially implemented** | `NotificationsPage.jsx`; `CONNECTION_REQUEST` routes to `/mentorship` (bug); 60s nav badge poll works. |
| **Search & filtering** | Partially implemented | Partially implemented | **Partially implemented** | Search exists on Alumni, Jobs, Mentors, Admin users API; missing on Events, Feed text search, and global navbar search. |
| **Admin dashboard** | Partially implemented | Partially implemented | **Partially implemented** | `AdminPage.jsx` covers metrics + queue; `GET /admin/users` unused; no role management or permission revocation. |
| **User verification** | Partially implemented | Implemented | **Partially implemented** | `AdminPage.jsx` verifies pending alumni; no unverify UI or institutional ID/roll-number verification field. |
| **Account settings** | Missing | Missing | **Missing** | No change-password, session revocation list, email preferences, or privacy settings. |
| **Media uploads** | Partially implemented | **Broken** (Account 403 + missing CSRF) | **Broken** | Profile avatar upload wired to `/api/media/images` (fails with Cloudinary 403 + route missing `requireCsrf`); post media upload unused (`mediaApi.js`). |

---

## 9. UI/UX Assessment

### 9.1 Current Visual System & Styling Inspection
- **Design Tokens (`frontend/src/index.css`):** Light & dark themes (`[data-theme="dark"]`) are cleanly tokenized via CSS custom properties (`--ink`, `--navy: #102b50`, `--blue: #245cc7`, `--surface`, `--line`, `--shadow-card`, `--motion-fast: 140ms`). Font stack uses `Inter, "Segoe UI Variable", "Segoe UI", system-ui, sans-serif`.
- **Tailwind CSS v4 Paradox:** `@tailwindcss/vite` and `@import "tailwindcss";` are configured, yet almost all UI styling lives in three hand-written, single-line minified CSS files (`components.css`, `landing.css`, `application.css`). Only `min-h-screen` in `MainLayout.jsx` uses a Tailwind utility class.
- **Typography Readability Issue (High Priority):** Across `application.css` and `landing.css`, font sizes are systematically undersized:
  - Post body text is `12px` (`line-height: 1.75`), comment text is `10px`, post author subtitle & counts are `9px`, comment timestamps are `8px`, sidebar listing titles are `9px`, and nav/action buttons drop to `9px`–`11px`.
  - On standard 1080p/768p Windows laptops (8 GB RAM / Core i3 target), `8px`–`11px` text impairs readability and WCAG usability.
- **Layout & Navigation:**
  - `PrimaryNavigation.jsx` handles desktop links, theme toggle, unread bell badge, profile link, and mobile drawer (`<=700px`), **but** authenticated users lack primary top-nav links for core LinkedIn-style sections (`Feed`, `My Network`, `Jobs`, `Events`, `Messaging`, `Notifications`) — currently the top bar always keeps public marketing links (`Home`, `About`, `Alumni`, `Events`, `Jobs`) and hides community tools inside `DashboardPage`'s left sidebar `Quick links`!
- **Accessibility & Interactive Patterns:**
  - Good baseline: semantic landmarks, `aria-label`s, `:focus-visible` outlines, `prefers-reduced-motion` support (`index.css:112-119`, `useReveal.js`), accessible `<Modal>` with focus restoration (`Modal.jsx`), and `Input` `aria-invalid`/`aria-describedby`.
  - Gaps: `PostCard` report/delete and `MentorshipPage`/`ProfilePage` mentorship prompts still call blocking native `window.prompt()` / `window.confirm()`; `PostCard` dropdown menu (`post-menu__popup`) lacks `Escape`/outside-click close; `nav-logout` at `<=900px` sets `font-size: 0` (acceptable with icon, though `aria-label` is missing on that button!).
- **Unused / Leftover Artifacts:** `frontend/src/App.css`, `frontend/src/assets/{hero.png,react.svg,vite.svg}`, `frontend/src/components/ui/Modal.jsx`, `frontend/src/components/ui/ToastViewport.jsx`, and `frontend/src/services/mediaApi.js`.

---

## 10. Bugs and Security Concerns

### 10.1 Bugs & Broken Behavior (Verified in Code)
1. **`toggleLike` `500` crash (`backend/src/controllers/posts.controller.js:52-63`):** `select: { id: true, isModerated: true }` omits `authorId`. Liking an unliked post inserts into `Like` and then throws a Prisma validation error on `notification.create({ recipientId: undefined })`, returning `500`.
2. **`listPosts` `500` on invalid category (`backend/src/controllers/posts.controller.js:13-15`):** `req.query.category` is passed unvalidated to Prisma `where`, crashing on any value outside `PostCategory`.
3. **Cloudinary upload `403` & swallowed error message (`node_modules/cloudinary/lib/uploader.js:524` + shared API key):** Shared API key lacks `actions=["create"]` (and `actions=["read"]` on `usage`). SDK `2.12.0` hides the `403` JSON body behind `UnexpectedResponse`. *(Resolution intentionally postponed.)*
4. **Hardcoded `0 connections` (`frontend/src/pages/DashboardPage.jsx:73`):** Never reflects actual accepted connection count.
5. **Misrouted `CONNECTION_REQUEST` notification (`frontend/src/pages/NotificationsPage.jsx:11`):** Clicking a connection request notification navigates to `/mentorship` instead of the requester's profile or a connections page.
6. **`ProfilePage` connect button doesn't update after request (`frontend/src/pages/ProfilePage.jsx:51-53`):** `connect()` shows a toast without refreshing `profile.relationship`.
7. **`MessagesPage` polling effect churn (`frontend/src/pages/MessagesPage.jsx:40-48`):** `conversations` in the `useEffect` dependency array re-runs `loadMessages` and recreates the 10s interval after every sent message.
8. **Unauthenticated `/auth/refresh` `401` on every public page load (`frontend/src/context/AuthContext.jsx:10-17`):** Every first-time visitor triggers a failing `POST /api/auth/refresh` on mount.
9. **Bidirectional duplicate `Connection` edge case (`backend/src/controllers/network.controller.js:22-24`):** If A→B was `REJECTED` and B sends to A, a second row `(B, A)` is created.
10. **Inconsistent avatar & save state (`PostCard.jsx:96`, `SavedPostsPage.jsx:16`):** Comment avatars omit `src={comment.author.profileImageUrl}`; unsaving from `/saved` keeps the card rendered until refresh.
11. **Missing media attachment on posts (`posts.routes.js`, `DashboardPage.jsx`):** `Media` table supports `postId`, `PostCard` renders `post.media`, but `POST /api/posts` has no way to link uploaded media.

### 10.2 Security Concerns
1. **Missing `requireCsrf` on `POST /api/media/images` (`backend/src/routes/media.routes.js:7`):** Unlike all other mutating endpoints, image upload does not verify `X-CSRF-Token`, allowing cross-site upload CSRF if `SameSite=Strict` is ever relaxed or bypassed on same-site subdomains.
2. **Unsafe URL Schemes Allowed in User-Provided Links (`profile.routes.js:18-20`, `opportunities.routes.js:10-11`):** Zod `z.string().url()` accepts `javascript:` and `data:` URIs. `ProfilePage.jsx` renders `profile.website` in `<a href>` and `profile.coverImageUrl` in inline CSS `url("...")`, and `DirectoryPage.jsx` renders `registrationUrl`/`applicationUrl` in `<a href>`. Enforce `http:`/`https:` protocol checks on both backend and frontend.
3. **In-Memory Rate Limiter (`backend/src/middleware/rateLimit.js`):** Single-process `Map` keyed by `req.ip` (without `trust proxy` config if behind a proxy) and only applied to `/auth/login` and `/auth/register` (not `/auth/refresh` or write-heavy endpoints).
4. **Session / Access Token Coupling (`backend/src/middleware/auth.js`):** `authenticate` verifies the stateless 1h JWT signature without checking `AuthSession.revokedAt`, so a logged-out access token remains valid until expiry if retained externally (though cookies are cleared on logout).

### 10.3 Analysis of the Five High-Severity `npm audit` Vulnerabilities

Ran `npm audit --json` at the workspace root (250 prod, 131 dev, 427 total dependencies):

| Package | Severity | Direct? | Advisory / CWE | Path & Scope | Fix Path & Impact |
| --- | --- | --- | --- | --- | --- |
| `zod` (`<4.6.6`, installed `^3.25.76`) | **High** | **Yes** (`backend`) | GHSA-mrhx-c7xc-m3w5 (CWE-770, CVSS 7.5): memory exhaustion on oversized constrained collections | Production dependency used in `env.js` & `validate.js` | Requires SemVer-major upgrade to `zod@4.6.7`. **Current mitigation:** `express.json({ limit: '1mb' })` caps payload size and schemas avoid large unconstrained arrays/sets. |
| `prisma` (`6.13.0-dev.1 - 7.10.0`) | **High** | **Yes** (`backend` `devDependencies`) | Transitive via `@prisma/config` | Dev/CLI only (`--omit=dev` excludes it) | Requires SemVer-major upgrade to `prisma@7.10.1`. |
| `@prisma/config` (`>=6.13.0-dev.1`) | **High** | No | Transitive via `deepmerge-ts` & `effect` | Dev/CLI only (under `prisma`) | Resolved by upgrading `prisma` to `7.10.1`. |
| `deepmerge-ts` (`<8.0.0`) | **High** | No | GHSA-ggr8-5vv4-36mx (CWE-674): stack exhaustion on recursive objects | Dev/CLI only (under `@prisma/config`) | Resolved by upgrading `prisma` to `7.10.1`. |
| `effect` (`<=3.22.0`) | **High** | No | GHSA-7589-6fvf-x4pw (CWE-1333): ReDoS in `Schema.TemplateLiteral` | Dev/CLI only (under `@prisma/config`) | Resolved by upgrading `prisma` to `7.10.1`. |

**Recommendation:** Do **not** run `npm audit fix --force` right now — upgrading `prisma` to v7 and `zod` to v4 are breaking major upgrades, and 4 of 5 advisories are dev-time Prisma CLI transitives with zero runtime exposure (`npm audit --omit=dev` has only `zod`, mitigated by 1 MB JSON body limit). Schedule dependency upgrades in a dedicated hardening phase.

---

## 11. UI/UX Development Plan (LinkedIn-Inspired College Identity)

### Visual Identity & Design System
- **Rebrand consistently** from `"Northstar Alumni"` to **AAA College Alumni Platform** (update `index.html`, `PrimaryNavigation`, `ErrorBoundary`, `HomePage`, `AboutPage`, `AuthPage`, `DashboardPage`, `ProfilePage`, `NotificationsPage`, and contact mailto).
- **Color & Surface System:** Preserve the clean light/dark theme tokens (`#f5f7fb` canvas, `#ffffff` elevated cards, `#102b50` deep collegiate navy, `#245cc7` primary action blue) and introduce a restrained **collegiate gold/amber accent** (`#b47d17` / `#d8a83e`) for verified alumni badges and milestones, creating a distinct academic-professional aesthetic.
- **Typography Scale Correction:** Establish a readable type scale in `index.css` / `application.css`:
  - Base body / post content: `14px`–`15px` (`line-height: 1.6`)
  - Secondary / metadata / timestamps: `12px` minimum (eliminate `8px`–`10px` unreadable text)
  - Card titles: `16px`–`18px`; Page titles: `24px`–`28px`
- **Unified Styling Approach:** Standardize on the existing CSS token architecture (`index.css` + modular feature stylesheets or clean Tailwind v4 utilities—avoiding mixing single-line minified CSS with ad-hoc overrides). Keep animations lightweight (CSS transitions + `useReveal` respecting `prefers-reduced-motion`, zero heavy animation libraries to stay fast on 8 GB RAM / i3).

### Layout, Navigation & Core UX Improvements
1. **Authenticated LinkedIn-Style Top Navigation Bar:** When logged in, display concise icon+label nav tabs (`Feed`, `My Network`, `Jobs`, `Events`, `Mentorship`, `Messages`, `Notifications`, and `Admin` for Staff/Admin) with active indicators, plus a compact profile/account dropdown (Profile, Saved Posts, Settings, Log out). Collapse cleanly to a bottom bar or drawer on `<768px` mobile.
2. **Replace All Native Dialogs:** Replace `window.prompt()` / `window.confirm()` in `PostCard.jsx`, `MentorshipPage.jsx`, and `ProfilePage.jsx` with the existing accessible `<Modal>` component (`frontend/src/components/ui/Modal.jsx`).
3. **3-Column Desktop / 2-Column Tablet / 1-Column Mobile Feed:**
   - **Desktop (`>=1024px`):** Sticky left profile & quick-stats card (with real connection count & role badge), center composer + category-filtered feed, sticky right upcoming events & latest jobs/mentorship highlights.
   - **Tablet (`700px–1024px`):** 2-column (profile/nav rail + feed) with opportunities collapsible or stacked cleanly.
   - **Mobile (`<700px`):** Single column with horizontal scrollable category chips and persistent navigation.
4. **Role-Tailored Experience:**
   - **Student:** Clear onboarding banner showing publishing status (`Pending` / `Approved` / `Request access` modal), easy mentor discovery, and internship filter.
   - **Alumni:** Clear verification status banner; once verified, prominent "Share a Job / Internship" & "Host an Event / Mentor" quick actions.
   - **Staff / Admin:** Dedicated moderation badge counts on the `Admin` nav tab, searchable user directory (`GET /api/admin/users`), and one-click announcement publishing.
5. **Loading, Empty & Error States:** Reuse `<Skeleton>` cards across all data pages (including `MessagesPage`, `NotificationsPage`, `AdminPage`, and `MentorshipPage`), add explicit retry buttons on fetch errors, and disable buttons with spinner feedback during mutations.

---

## 12. Prioritized Development Roadmap

Preserves existing working PostgreSQL schema, Prisma migrations, Express auth/CSRF architecture, and leaves Cloudinary permission resolution & production Docker deployment for their dedicated later phases.

### Phase 1: Critical Bug Fixes, Security Hygiene & Branding Foundation
- **Preserve:** Prisma schema/migrations, JWT/CSRF auth flow, public endpoints, Docker config.
- **Fix:**
  - Fix `toggleLike` missing `authorId` in `backend/src/controllers/posts.controller.js`.
  - Validate `category` query parameter in `listPosts` (`backend/src/controllers/posts.controller.js`) and optimize `likes` include to filter by `req.user.sub`.
  - Add `requireCsrf` to `POST /api/media/images` (`backend/src/routes/media.routes.js`).
  - Add `http:`/`https:` URL protocol validation to `profile.routes.js` and `opportunities.routes.js` (and safe link helper on frontend).
  - Fix `NotificationsPage.jsx` `CONNECTION_REQUEST` routing and `ProfilePage.jsx` `connect()` state update.
  - Fix `MessagesPage.jsx` polling dependency loop and `DashboardPage.jsx` hardcoded `0 connections`.
  - Fix `AuthPage.jsx` redirect to preserve query strings (`location.state?.from`).
- **Improve:** Rebrand UI strings from `"Northstar Alumni"` to **AAA College Alumni Platform**, upgrade base typography sizes (`12px` min metadata, `14px–15px` body), and clean up unused template files (`App.css`, `assets/{hero.png,react.svg,vite.svg}`).
- **Tests:** Add backend unit/integration tests for `toggleLike`, `listPosts` category validation, `requireCsrf`, and URL protocol validation.

### Phase 2: Complete Core Networking & Authenticated Navigation (UI + Minimal Backend Polish)
- **Newly Develop:**
  - Role-aware authenticated navigation bar in `PrimaryNavigation.jsx`.
  - **My Network / Connections Page (`/network`)** wired to existing `GET /api/network/connections`, `PATCH /api/network/connections/:requestId/respond`, and searchable member discovery (also fix bidirectional `REJECTED` duplicate edge case in `network.controller.js` + add withdraw/remove connection support if approved).
  - Replace `window.prompt()`/`window.confirm()` across `PostCard.jsx`, `MentorshipPage.jsx`, and `ProfilePage.jsx` with `Modal.jsx`.
  - Upgrade `MentorshipPage.jsx` to derive already-requested status from `GET /api/network/mentorships` and enforce 10-char minimum in UI.
  - Upgrade `MessagesPage.jsx` with a "New conversation" selector for accepted connections with no prior messages.
- **Tests:** Verify connection request/accept/reject, mentorship request/accept/decline, and messaging flows end-to-end.

### Phase 3: Jobs, Events, Announcements & Feed Composer Enhancements
- **Improve / Newly Develop:**
  - Dedicated authenticated `/jobs` & `/events` experiences (preserving public directory access) adding:
    - Job/Internship filter (`All` / `Jobs` / `Internships`), Create Job/Internship modal (`POST /api/jobs`), and Close Job action (`PATCH /api/jobs/:id/close`) for authorized creators & Staff/Admin.
    - Event search, Create Event modal (`POST /api/events`), and in-app RSVP/Registration button (`POST /api/events/:id/registrations`).
    - Authenticated `GET /api/jobs` and `GET /api/events` endpoints (returning registration status & creator's closed/draft listings) when ready.
  - Upgrade `DashboardPage` post composer with optional `title` and `category` selector (`NORMAL`, `JOB`, `INTERNSHIP`, `HACKATHON`, `WEBINAR`, `EVENT`, plus Staff/Admin `ANNOUNCEMENT` support via future additive migration if desired).
  - Add department & graduation year filter controls to Alumni Directory (`DirectoryPage.jsx`).
  - Add a proper `NotFoundPage` (`*` route in `AppRoutes.jsx`).

### Phase 4: Expanded Profiles, Account Settings & Staff/Admin Console
- **Newly Develop:**
  - **Account Settings Page (`/settings`):** Change password endpoint & UI, active session list/revocation (`AuthSession`), and profile visibility/mentorship opt-in controls.
  - **Staff/Admin Console (`AdminPage.jsx`):** Wire `GET /api/admin/users` into a searchable user table, add alumni unverify toggle, student `canPublish` revocation (`REVOKED`), and report review notes modal.
  - **Schema Expansion (additive Prisma migrations only when approved):** Add `isMentor` / `skills` / `Experience` / `Education` models, `WORKSHOP` / `ANNOUNCEMENT` categories, `User.isActive`, and `Notification` target entity references.

### Phase 5: Cloudinary Resolution, Real-Time Polish & Security/Production Hardening
- **Resolve Cloudinary API Key Permissions:** Update the shared/dev Cloudinary API key permissions (`create`, `read`, `delete`) and verify `npm --workspace backend run cloudinary:upload-smoke` passes.
- **Wire Media Uploads Completely:** Connect `mediaApi.js` to `DashboardPage` post composer (`mediaIds` on `POST /api/posts`), `ProfilePage` cover image upload, and cleanup on post deletion.
- **Dependency & Security Hardening:** Plan controlled upgrades for `zod` (v4) and `prisma` (v7) to clear all 5 `npm audit` high advisories, add persistent/Redis-backed rate limiting if scaling, configure email-based password reset (`ForgotPasswordPage`), and finalize production deployment / HTTPS / Docker settings.

---

## 13. Recommended First Development Task

**Task: Fix Critical Backend `toggleLike` Crash + Security/Routing Quick Wins (Phase 1A)**

Why start here:
- **Highest impact, minimal risk, zero schema changes:** Fixes a guaranteed `500` crash on post likes (`posts.controller.js`), closes the missing CSRF check on `/api/media/images` (`media.routes.js`), prevents `500` errors on invalid `?category=` feed filters, fixes broken `CONNECTION_REQUEST` notification routing (`NotificationsPage.jsx`), and updates `DashboardPage.jsx` to show the real connection count instead of hardcoded `0`.
- **Files involved:**
  - `backend/src/controllers/posts.controller.js`
  - `backend/src/routes/media.routes.js`
  - `backend/src/routes/profile.routes.js` & `backend/src/routes/opportunities.routes.js` (HTTP/HTTPS URL refinement)
  - `frontend/src/pages/NotificationsPage.jsx`
  - `frontend/src/pages/DashboardPage.jsx`
  - `frontend/src/pages/ProfilePage.jsx`
- **Verification:** Run `npm --workspace backend test`, `npm run lint`, add unit/controller tests for `toggleLike` & URL validation, and manually verify liking, commenting, connecting, and notification clicks in the running local app (`http://localhost:5173`).

---

*End of report. Awaiting your approval before making any code, dependency, or configuration changes.*

# Phase 2A — Independent College Administration Portal Report

**Date:** 2026-12-20
**Branch:** `feature/platform-enhancement`
**Base Commit:** `2cf1200`

---

## 1. Admin Application Architecture

Phase 2A introduces an **independent React 19 + Vite 8 administration frontend** (`admin/`) running on `http://localhost:5175`, communicating with the **shared Express 5 backend** (`http://localhost:5000`) and **shared PostgreSQL 17 database** (`port 5433`). The member website (`frontend/` on `http://localhost:5173`) remains visually and functionally preserved with no admin login links or redesigns.

### Session Isolation & Privilege Crossover Prevention
Because browsers scope cookies by hostname (`localhost`) rather than TCP port, running two SPAs on `localhost:5173` and `localhost:5175` against one API on `localhost:5000` requires strict cookie & claim separation:

| Concern | Member Frontend (`5173`) | Admin Portal (`5175`) |
| --- | --- | --- |
| Auth Endpoints | `/api/auth/*` | `/api/admin/auth/*` (no public `/register`) |
| Access Cookie | `accessToken` (`HttpOnly`, `SameSite=Strict`, `Path=/`) | `adminAccessToken` (`HttpOnly`, `SameSite=Strict`, `Path=/api/admin`) |
| Refresh Cookie | `refreshToken` (`HttpOnly`, `SameSite=Strict`, `Path=/`) | `adminRefreshToken` (`HttpOnly`, `SameSite=Strict`, `Path=/api/admin/auth`) |
| CSRF Cookie | `csrfToken` (`SameSite=Strict`, `Path=/`) | `adminCsrfToken` (`SameSite=Strict`, `Path=/`) |
| JWT `portal` Claim | `'member'` | `'admin'` |
| Admin Role Rule | `STUDENT` / `ALUMNI` / `STAFF` / `ADMIN` | **Strictly `ADMIN` only** (`authenticateAdmin` verifies active `AuthSession` + `user.role === 'ADMIN'`) |
| Theme Storage Key | `college-network-theme` | `aaa-admin-theme` |

Additionally, a latent Express router-mounting bug was discovered and fixed in `backend/src/routes/opportunities.routes.js`: `opportunitiesRoutes` (mounted at `/api`) previously used router-level `router.use(authenticate)`, which intercepted subsequent `/api/*` routers including `/api/admin/auth/login`. Moving `authenticate` onto the four individual opportunity routes ensures `/api/admin/auth/*` executes cleanly without member-cookie interference.

---

## 2. New Folder Structure

```text
admin/
├── .env.example
├── eslint.config.js
├── index.html
├── package.json
├── vite.config.js
├── public/
│   ├── fonts/
│   │   ├── OFL.txt
│   │   ├── inter-latin-400.woff2
│   │   └── inter-latin-600.woff2
│   └── images/
│       └── college-logo.png
└── src/
    ├── App.jsx
    ├── main.jsx
    ├── index.css
    ├── components/
    │   └── AdminLayout.jsx
    ├── context/
    │   ├── AdminAuthContext.jsx
    │   └── ThemeContext.jsx
    ├── pages/
    │   ├── AdminLoginPage.jsx
    │   ├── DashboardPage.jsx
    │   ├── EmailAccessPage.jsx
    │   ├── MembersPage.jsx
    │   ├── PlannedModulePage.jsx
    │   └── SettingsPage.jsx
    ├── services/
    │   └── adminApi.js
    └── styles/
        └── admin.css
```

---

## 3. Startup Commands & Port Configuration

### Port Allocation
- **Member Frontend (`frontend/`):** `http://localhost:5173` (`strictPort: true`, Vite DevTools disabled)
- **Admin Portal (`admin/`):** `http://localhost:5175` (`strictPort: true`, Vite DevTools disabled)
- **Shared Backend (`backend/`):** `http://localhost:5000`
- **Shared PostgreSQL:** `localhost:5433`

### Root Workspace Scripts (`package.json`)
- `npm run dev` — Starts backend (`5000`) + member frontend (`5173`) (preserved)
- `npm run dev:backend` — Starts backend (`5000`)
- `npm run dev:frontend` — Starts member frontend (`5173`)
- `npm run dev:admin` — Starts independent admin portal (`5175`)
- `npm run dev:all` — Starts backend (`5000`), member frontend (`5173`), and admin portal (`5175`) together
- `npm run build` — Builds member frontend
- `npm run build:admin` — Builds admin portal
- `npm run lint` — Lints member frontend
- `npm run lint:admin` — Lints admin portal

---

## 4. Authentication & Authorization Implementation

- **Admin Auth Endpoints (`backend/src/routes/adminAuth.routes.js`, `backend/src/controllers/adminAuth.controller.js`):**
  - `GET /api/admin/auth/csrf` — Issues `adminCsrfToken` cookie.
  - `POST /api/admin/auth/login` — Rate-limited (`10` req / 15 min), CSRF-protected (`requireAdminCsrf`), verifies password via `bcrypt`, rejects non-`ADMIN` accounts (`STUDENT`, `ALUMNI`, `STAFF`) and invalid passwords with generic `401 Invalid email or password`, creates `AuthSession`, and sets path-scoped `HttpOnly` cookies.
  - `POST /api/admin/auth/refresh` — Rotates `AuthSession` refresh token hash and issues fresh `adminAccessToken` / `adminRefreshToken` cookies (`portal === 'admin'`, `role === 'ADMIN'`).
  - `POST /api/admin/auth/logout` — Revokes the `AuthSession` in PostgreSQL and clears admin cookies without affecting any member session on `5173`.
  - `GET /api/admin/auth/me` — Protected by `authenticateAdmin` (JWT + `portal === 'admin'` + active non-revoked `AuthSession` + live DB `user.role === 'ADMIN'`).
- **CORS (`backend/src/app.js`, `backend/src/config/env.js`):**
  - Explicit origin allowlist `[env.FRONTEND_URL, env.ADMIN_URL]` (`http://localhost:5173` and `http://localhost:5175` by default) with `credentials: true`; untrusted origins receive no `Access-Control-Allow-Origin` header.
- **Admin API Routes (`backend/src/routes/admin.routes.js`):**
  - Requests originating from `ADMIN_URL` or carrying `adminAccessToken` strictly require `authenticateAdmin` (`role === 'ADMIN'`) and `requireAdminCsrf` on mutations. Existing `STAFF`/`ADMIN` member-portal requests from `5173` remain functional without privilege crossover.

---

## 5. Secure Local Admin Bootstrap Instructions

Database inspection confirmed `0` `ADMIN` and `0` `STAFF` accounts currently exist (`1 STUDENT`, `1 ALUMNI`). No administrator credentials were invented or hardcoded.

To provision the initial local `ADMIN` account safely:

```powershell
npm --workspace backend run admin:bootstrap
```

- Script: `backend/scripts/bootstrap-admin.js`
- Prompts interactively for **full name**, **email**, and **masked password** (minimum 10 characters; also accepts shell-scoped `BOOTSTRAP_ADMIN_NAME`, `BOOTSTRAP_ADMIN_EMAIL`, `BOOTSTRAP_ADMIN_PASSWORD` for non-interactive local runs).
- Aborts without modifying the database if an `ADMIN` account already exists or if the target email already belongs to another user.
- Stores only a `bcrypt` (cost factor 12) `passwordHash` with `role: 'ADMIN'`.

---

## 6. Admin Dashboard & Email Access Management Status

| Sidebar Module | Route | Status | Details |
| --- | --- | --- | --- |
| **Dashboard** | `/` | **Implemented** | Live DB counts via `GET /api/admin/metrics` (`students`, `alumni`, `unverifiedAlumni`, `staff`, `admins`, `posts`, `jobs`, `events`, `openReports`, `pendingPermissions`) + pending alumni queue via `/api/admin/moderation/queue`. |
| **Email Access Management** | `/email-access` | **UI Foundation (Phase 2B/2C Planned)** | Implements Grant Email Access layout (`STUDENT`/`ALUMNI` selector, email input, disabled submit) and Authorized Email Registry table (`Email address`, `Assigned role`, `Access status`, `Registration status`, `Date granted`, `Granted by`, `Search/Filters`, `Revoke access`). Honest status notice; zero simulated saves. |
| **Students** | `/students` | **Implemented (Read-only Directory)** | Live paginated/searchable student accounts via `GET /api/admin/users?role=STUDENT`. |
| **Alumni** | `/alumni` | **Implemented (Directory + Verification)** | Live paginated/searchable alumni accounts via `GET /api/admin/users?role=ALUMNI` with live `Verify`/`Unverify` toggle via `PATCH /api/admin/alumni/:userId/verification`. |
| **Community Posts** | `/posts` | **Planned Module** | Shows live DB active post count from `/api/admin/metrics`; full CRUD/moderation controls marked Planned. |
| **Jobs and Internships** | `/jobs` | **Planned Module** | Shows live DB listing count from `/api/admin/metrics`; management controls marked Planned. |
| **Events** | `/events` | **Planned Module** | Shows live DB event count from `/api/admin/metrics`; management controls marked Planned. |
| **Settings** | `/settings` | **Implemented** | Active admin identity, security/cookie-scope summary, and persistent light/dark theme toggle. |

---

## 7. Files Modified & Created

### Modified
- `package.json` — Added `"admin"` workspace and `dev:admin`, `build:admin`, `lint:admin`, `dev:all` scripts.
- `backend/.env.example` — Added `ADMIN_URL=http://localhost:5175` template variable.
- `backend/package.json` — Added `"admin:bootstrap"` script.
- `backend/src/config/env.js` — Added `ADMIN_URL` with default `http://localhost:5175`.
- `backend/src/app.js` — Multi-origin CORS allowlist (`FRONTEND_URL`, `ADMIN_URL`) and `/api/admin/auth` mount.
- `backend/src/utils/tokens.js` — Added `portal` claim (`'member'` / `'admin'`) to access & refresh JWTs.
- `backend/src/middleware/csrf.js` — Added `requireAdminCsrf` (`adminCsrfToken` cookie check).
- `backend/src/middleware/auth.js` — Added `authenticateAdmin` (active session + `portal === 'admin'` + DB `ADMIN` check) and guarded `authenticate` against admin-portal tokens.
- `backend/src/controllers/admin.controller.js` — Added real DB counts (`unverifiedAlumni`, `admins`, `jobs`, `events`) to `platformMetrics`.
- `backend/src/routes/admin.routes.js` — Enforced strict `authenticateAdmin` + `requireAdminCsrf` for admin-portal requests.
- `backend/src/routes/opportunities.routes.js` — Replaced router-wide `router.use(authenticate)` with per-route `authenticate` so sibling `/api/admin/auth/*` routes are not intercepted.
- `frontend/vite.config.js` — Disabled `@vitejs/devtools` launcher (`devtools: false`) while preserving `port: 5173` and `strictPort: true`.

### Created
- `admin/` — Full independent React + Vite admin portal (`package.json`, `vite.config.js`, `eslint.config.js`, `.env.example`, `index.html`, `public/`, `src/`).
- `backend/src/controllers/adminAuth.controller.js`
- `backend/src/routes/adminAuth.routes.js`
- `backend/scripts/bootstrap-admin.js`
- `backend/tests/phase2a.adminAuth.test.js`
- `docs/PHASE_2A_ADMIN_PORTAL_REPORT.md`

---

## 8. Dependency & Lockfile Requirements

- **Preserved `package-lock.json`:** Existing local `package-lock.json` modifications were left completely untouched and no `npm install` or dependency upgrades were executed.
- **How `admin/` runs right now:** `admin/package.json` uses the exact dependency versions already hoisted in root `node_modules/` (`react`, `react-dom`, `react-router-dom`, `axios`, `lucide-react`, `react-hot-toast`, `tailwindcss`, `@tailwindcss/vite`, `vite`, `eslint`), allowing `npm run dev:admin`, `npm run build:admin`, and `npm run lint:admin` to succeed immediately.
- **Required lockfile step (awaiting your approval):** Once you approve updating `package-lock.json`, run `npm install` from the repository root so npm formally records the new `"admin"` workspace entry and `node_modules/admin` workspace link inside `package-lock.json`.

---

## 9. Test, Build & Runtime Verification Results

All checks below ran **after** the final source edits:

| Check | Result | Notes |
| --- | --- | --- |
| `npm --workspace backend test` | **Passed (10/10)** | 7 prior tests + 3 Phase 2A test blocks (`CORS` origins, `ADMIN`-only login/CSRF/generic errors, cross-portal token/session isolation). |
| `npm --workspace backend run db:validate` | **Passed** | `backend/prisma/schema.prisma` valid. |
| `npm run lint` | **Passed** | Member frontend ESLint clean (0 errors). |
| `npm run lint:admin` | **Passed** | Admin portal ESLint clean (0 errors). |
| `npm --workspace frontend run build` | **Passed** | `2334` modules transformed cleanly. |
| `npm run build:admin` | **Passed** | `2308` modules transformed cleanly. |
| `git diff --check -- . ':!package-lock.json'` | **Passed** | Zero whitespace errors. |
| `npm run dev:all` live startup | **Verified** | Backend (`5000`), member frontend (`5173`), and admin portal (`5175`) started concurrently and served requests. |
| `strictPort: true` check on `5175` | **Verified** | Second `npm run dev:admin` exited with code `1` (`Found another Vite dev process for this project at http://localhost:5175/`) instead of switching to `5176`. |
| Vite DevTools removal check | **Verified** | Neither `http://localhost:5173/` nor `http://localhost:5175/` HTML injects `/__devtools/embedded.js` or `html-proxy`. |
| Live API + PostgreSQL Isolation Check | **Verified** | Tested with temporary synthetic `ADMIN` + `STUDENT` accounts (deleted in `finally`): student rejected (`401 Invalid email or password`) on `/api/admin/auth/login`, member cookies rejected on `5175` `/api/admin/*` (`401`), admin cookies rejected on `5173` `/api/auth/me` (`401`), admin login/metrics/users/queue/refresh/logout (`200`/`204`) all succeeded. |

### Actual Browser Verification Results
- **Headless Microsoft Edge DOM Verification (`msedge --headless --dump-dom`):**
  - Rendered `http://localhost:5175/login`: Verified `AAA College Admin Portal` title, college crest (`/images/college-logo.png`), `Institutional Governance Portal`, `Admin Access Only`, email/password inputs, theme toggle, and zero Vite DevTools elements.
  - Rendered `http://localhost:5173/`: Verified `AAA College Alumni Platform` landing page, college crest, navigation, and zero Vite DevTools elements.
- **Not Executed in Browser UI:** Full interactive browser click-through after logging in as an `ADMIN` inside Chrome/Edge DevTools (including toggling light/dark inside the authenticated admin shell and clicking Alumni verify in-browser) was not performed because Chrome remote debugging was unavailable and no persistent `ADMIN` account has been bootstrapped yet; authenticated admin endpoints and UI rendering of the login/landing pages were verified directly.

---

## 10. Remaining Security Limitations (Deferred to Phase 2B / 2C)

1. **Open Self-Registration on Member Frontend (`5173`):** Public `POST /api/auth/register` still allows anyone to create a `STUDENT` or unverified `ALUMNI` account until Phase 2B/2C allowlist enforcement and email ownership verification are implemented.
2. **`AuthSession` Check on Stateless Member Access Tokens:** Member `authenticate` middleware (`backend/src/middleware/auth.js`) remains stateless for 1h JWTs (unlike `authenticateAdmin`, which validates `AuthSession` in PostgreSQL on every request).
3. **Bootstrap Admin Account Pending Developer Input:** No `ADMIN` account exists in PostgreSQL yet until you run `npm --workspace backend run admin:bootstrap` with your chosen credentials.
4. **Cloudinary `403` & `npm audit` Advisories:** Still deferred per project plan.

---

## 11. Proposed Allowlist Database Architecture for Phase 2B

When approved for Phase 2B, introduce an additive Prisma migration with an `EmailAllowlist` (or `AuthorizedEmail`) model and link it cleanly to `User` and `AuthSession`:

```prisma
enum AllowlistStatus {
  ACTIVE
  REVOKED
}

model AuthorizedEmail {
  id             String          @id @default(uuid()) @db.Uuid
  email          String          @unique
  assignedRole   UserRole        // Restricted in API validation to STUDENT or ALUMNI
  status         AllowlistStatus @default(ACTIVE)
  grantedById    String?         @db.Uuid
  registeredUserId String?       @unique @db.Uuid
  grantedAt      DateTime        @default(now())
  revokedAt      DateTime?
  registeredAt   DateTime?
  updatedAt      DateTime        @updatedAt

  grantedBy      User?           @relation("AllowlistGrantor", fields: [grantedById], references: [id], onDelete: SetNull)
  registeredUser User?           @relation("AllowlistRegisteredUser", fields: [registeredUserId], references: [id], onDelete: SetNull)

  @@index([status, assignedRole, grantedAt])
}
```

### Phase 2B / 2C Enforcement Flow
1. **Phase 2B (Admin Allowlist APIs + UI):**
   - `GET /api/admin/allowlist` (search, role filter, status filter, pagination, registration status derived from `registeredUserId` / `registeredAt`).
   - `POST /api/admin/allowlist` (admin grants `STUDENT` or `ALUMNI` access to normalized lowercase email).
   - `PATCH /api/admin/allowlist/:id/revoke` (sets `status: REVOKED`, `revokedAt: now()`, preventing future registration if not yet registered).
   - `POST /api/auth/register` validates `AuthorizedEmail` (`status === 'ACTIVE'` and `registeredUserId === null`), assigns `role` strictly from `AuthorizedEmail.assignedRole` (ignoring any client-tampered role), and atomically links `registeredUserId` + `registeredAt` inside `prisma.$transaction`.
2. **Phase 2C (Email Ownership Verification):**
   - Require a time-limited, single-use signed/hashed verification token sent to the authorized email address before activating the account (`emailVerifiedAt` on `User`), ensuring only the true owner of an allowlisted email can complete onboarding.

---

*Stopped after Phase 2A. Awaiting your approval before updating `package-lock.json` (`npm install` for the `admin` workspace) or starting Phase 2B.*

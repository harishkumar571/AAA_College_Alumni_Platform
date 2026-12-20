# Phase 2B — Functional Email Access Management Report

**Date:** 2026-12-20
**Branch:** `feature/platform-enhancement`
**Prerequisite State:** Phase 2A admin portal (`localhost:5175`), shared Express backend (`localhost:5000`), member frontend (`localhost:5173`), PostgreSQL 17 (`localhost:5433`), and developer-provisioned `ADMIN` account preserved.

---

## 1. Database Model & Additive Migration Details

### Schema Additions (`backend/prisma/schema.prisma`)
- Added `enum AllowlistStatus { ACTIVE REVOKED }`.
- Added `model AuthorizedEmail`:
  - `id` (`UUID` primary key)
  - `email` (`String @unique` — stored trimmed and lowercased)
  - `assignedRole` (`UserRole` — restricted by backend validation/service to `STUDENT` or `ALUMNI`)
  - `status` (`AllowlistStatus @default(ACTIVE)`)
  - `grantedById`, `revokedById`, `restoredById` (nullable `UUID` foreign keys to `User` with `onDelete: SetNull` for admin audit trail)
  - `registeredUserId` (`UUID? @unique`, nullable foreign key to `User` with `onDelete: SetNull` to derive registration status from actual user creation)
  - Timestamps: `grantedAt`, `revokedAt`, `restoredAt`, `registeredAt`, `updatedAt`
  - Indexes: `(status, assignedRole, grantedAt)` and `(registeredUserId)`
- Added virtual back-relations on `User` (`grantedEmailAllowlists`, `revokedEmailAllowlists`, `restoredEmailAllowlists`, `allowlistEntry`).

### Migration History
- **Applied additive migration:** `backend/prisma/migrations/20261220142000_email_allowlist/migration.sql`
- Note: `prisma migrate dev` reported `P3014` because the local `alumni_admin` database role does not hold `CREATEDB` permission for a shadow database. The migration DDL was generated directly via `prisma migrate diff`, applied cleanly with `npm --workspace backend run db:deploy`, verified via `npx prisma migrate status` (`Database schema is up to date!`), and `PrismaClient` was regenerated (`npm --workspace backend run db:generate`).
- Existing migrations (`init`, `platform_foundation`, `platform_features`) and existing `User` rows (`1 STUDENT`, `1 ALUMNI`, `1 ADMIN`) were completely preserved without auto-authorizing legacy accounts.

---

## 2. Reusable Authorization Service & ADMIN-Only APIs

### Reusable Service (`backend/src/services/allowlist.service.js`)
- `normalizeAllowlistEmail(email)` — trims and lowercases email addresses.
- `checkRegistrationAuthorization(email, db)` — reusable Phase 2C gate returning `{ authorized, reason, assignedRole, allowlistId }` only when an `AuthorizedEmail` record exists with `status === 'ACTIVE'`, `registeredUserId === null`, and `assignedRole` in `['STUDENT', 'ALUMNI']`.
- `markAllowlistRegistered({ allowlistId, userId }, tx)` — atomic Phase 2C claim helper setting `registeredUserId` and `registeredAt` inside a Prisma transaction.
- CRUD/audit helpers: `getAllowlistSummary`, `listAllowlistEntries`, `grantAllowlistAccess`, `revokeAllowlistAccess`, `restoreAllowlistAccess`, `updateAllowlistAssignedRole`.

### ADMIN-Only Endpoints (`backend/src/routes/admin.routes.js`, `backend/src/controllers/allowlist.controller.js`)
All allowlist endpoints sit behind `authenticateAdmin` (strict `adminAccessToken`, `portal === 'admin'`, active non-revoked `AuthSession`, live DB `role === 'ADMIN'`) and `requireAdminCsrf` (`adminCsrfToken` cookie/header check on all mutations):

| Method & Endpoint | Validation & Behavior |
| --- | --- |
| `GET /api/admin/allowlist` | Paginated (`page`, `limit` 1–50), filters by `search` (email or granting admin), `role` (`STUDENT`/`ALUMNI`), `status` (`ACTIVE`/`REVOKED`), `registrationStatus` (`REGISTERED`/`AWAITING_REGISTRATION`); returns `data`, `summary`, `pagination`. |
| `POST /api/admin/allowlist` | Validates email and role (`STUDENT` or `ALUMNI` only), normalizes email to lowercase, rejects duplicates (case-insensitive) and existing/legacy `User` emails with `409`, creates `AuthorizedEmail` without creating any `User` or password (`201 Created`). |
| `PATCH /api/admin/allowlist/:allowlistId/role` | Updates `assignedRole` (`STUDENT` or `ALUMNI`) only when `registeredUserId === null` (`409` if already registered). |
| `PATCH /api/admin/allowlist/:allowlistId/revoke` | Sets `status: 'REVOKED'`, `revokedAt`, `revokedById` only when unused (`registeredUserId === null`); rejects with `409` if already registered. |
| `PATCH /api/admin/allowlist/:allowlistId/restore` | Restores `REVOKED` unused allowlist entry back to `ACTIVE`, recording `restoredAt` and `restoredById`. |

Also updated `listUsers` in `backend/src/controllers/admin.controller.js` to include `allowlistEntry` metadata so legacy accounts are distinguished from allowlist-authorized accounts.

---

## 3. Functional Email Access Management UI & Dashboard Integration

- **Navigation (`admin/src/components/AdminLayout.jsx`):** Removed the `Phase 2B` badge from `Email Access Management` as the feature is now active.
- **Email Access Management (`admin/src/pages/EmailAccessPage.jsx`):**
  - Replaced the Phase 2A placeholder screen with a full live allowlist screen supporting light and dark themes.
  - Summary cards: `Total Authorized Emails`, `Authorized Students`, `Authorized Alumni`, and `Awaiting Registration` (with `registered` sub-count).
  - **Grant Email Access** workflow: button opens the authorization panel → role selector (`Student` / `Alumni`) + email input → inline confirmation step (`Confirm & Grant Access`) → saves to PostgreSQL and refreshes the registry immediately.
  - Search & Filters: text search, Role filter, Authorization status filter (`Active` / `Revoked`), Registration status filter (`Awaiting registration` / `Registered`).
  - Registry table columns: `Email address`, `Assigned role` (editable inline before registration), `Authorization status`, `Registration status`, `Granted date`, `Granted by`, and `Actions` (`Revoke` / `Restore` with confirmation dialog, or `Account Registered` protection badge).
  - Displays a clear notice that public registration restriction and email OTP delivery are pending Phase 2C.
- **Dashboard Metrics (`admin/src/pages/DashboardPage.jsx`, `backend/src/controllers/admin.controller.js`):**
  - Separates **Email Access Allowlist Metrics** (`Authorized Student Emails`, `Authorized Alumni Emails`, `Awaiting Registration`, `Registered Authorized Members`) from **Registered Accounts & Platform Activity** so authorized emails are never confused with registered accounts.
- **Members Directory (`admin/src/pages/MembersPage.jsx`):**
  - Added an **Account Origin** column showing `Allowlist` vs `Legacy account`.

---

## 4. Security Checks

- Ordinary `STUDENT`, `ALUMNI`, `STAFF`, and unauthenticated callers are rejected (`401`/`403`) on `/api/admin/allowlist*`, even when carrying a `5173` member cookie or Bearer token.
- All allowlist mutations require `adminCsrfToken` (`403` when missing/mismatched).
- Emails are normalized (`trim().toLowerCase()`) and deduplicated case-insensitively at both the service layer and PostgreSQL unique index (`AuthorizedEmail_email_key`).
- Existing registered users cannot be silently deleted, suspended, role-changed, or revoked via allowlist actions (`409 Conflict` when `registeredUserId` is present; `409 Conflict` when attempting to allowlist an existing/legacy user email).

---

## 5. Automated Test & Build Results

All checks ran **after** the final code edit:

| Check | Result | Notes |
| --- | --- | --- |
| `npm --workspace backend test` | **Passed (11/11)** | Includes `backend/tests/phase2b.allowlist.test.js` covering student/alumni grant, invalid email/role (`400`), case-insensitive normalization & duplicates (`409`), legacy account protection (`409`), non-admin/unauth rejection (`401`), CSRF (`403`), search/filter, role update, revoke/restore, Phase 2C claim protection (`409`), and dashboard metrics. Temporary test records cleaned up in `finally`. |
| `npm --workspace backend run db:validate` | **Passed** | `schema.prisma` valid. |
| `npm run lint` | **Passed** | Member frontend ESLint clean. |
| `npm run lint:admin` | **Passed** | Admin portal ESLint clean. |
| `npm --workspace frontend run build` | **Passed** | `2334` modules built cleanly. |
| `npm run build:admin` | **Passed** | `2308` modules built cleanly. |
| `git diff --check -- . ':!package-lock.json'` | **Passed** | Zero whitespace errors. |

---

## 6. Live API & Browser Verification

- **Live Multi-Server Runtime (`npm run dev:all`):** Verified backend (`5000`), member frontend (`5173`), and admin portal (`5175`) running concurrently.
- **Live HTTP API Check against PostgreSQL (`http://localhost:5000/api` with `Origin: http://localhost:5175`):** Using an isolated temporary `ADMIN` and temporary allowlist records (all deleted in `finally`, leaving `1 STUDENT`, `1 ALUMNI`, `1 ADMIN`, and `0` allowlist rows):
  - Admin login (`200`), grant student (`201`), grant alumni (`201`), search/summary (`200`), revoke (`200` → `REVOKED`), restore (`200` → `ACTIVE`), and allowlist dashboard metrics (`200`) all succeeded against PostgreSQL.
- **Headless Microsoft Edge Render Check:** Verified `http://localhost:5175/email-access` renders the protected-route redirect cleanly to the `AAA College Admin Portal` `Administrator Sign In` screen (`ADMIN_LOGIN_GATE_RENDERED=True`, `TITLE_OK=True`).
- **Scope Note on Interactive Authenticated Click-Through:** Interactive browser DOM clicking inside an authenticated session on `http://localhost:5175/email-access` was not automated via Chrome DevTools (remote debugging unavailable); end-to-end API persistence and headless Edge route rendering were verified directly.

---

## 7. Files Modified & Created

### Modified
- `backend/prisma/schema.prisma`
- `backend/src/controllers/admin.controller.js`
- `backend/src/routes/admin.routes.js`
- `admin/src/components/AdminLayout.jsx`
- `admin/src/pages/DashboardPage.jsx`
- `admin/src/pages/EmailAccessPage.jsx`
- `admin/src/pages/MembersPage.jsx`

### Created
- `backend/prisma/migrations/20261220142000_email_allowlist/migration.sql`
- `backend/src/services/allowlist.service.js`
- `backend/src/controllers/allowlist.controller.js`
- `backend/tests/phase2b.allowlist.test.js`
- `docs/PHASE_2B_EMAIL_ACCESS_REPORT.md`

---

## 8. Remaining Limitations (Transitional State Until Phase 2C)

- **Public registration (`POST /api/auth/register` on `localhost:5173`) remains unrestricted** and does **not** yet enforce the `AuthorizedEmail` allowlist or verify email ownership. The platform is **not production-ready** until Phase 2C is complete.
- Legacy accounts created prior to Phase 2C remain marked as `Legacy account` in the admin user directory and are not linked to `AuthorizedEmail`.
- `package-lock.json` remains in its pre-existing unstaged state (awaiting your lockfile decision before committing).

---

## 9. Phase 2C Registration Enforcement Plan

1. **Enforce Allowlist in `POST /api/auth/register`:** Call `checkRegistrationAuthorization(email)` inside `auth.controller.js`; reject unauthorized or revoked emails with a safe error, ignore any client-supplied role, and assign `role` strictly from `AuthorizedEmail.assignedRole`.
2. **Email Ownership Verification (OTP / Verification Link):** Require a short-lived, single-use hashed email verification token sent to the authorized address before activating the account (`emailVerifiedAt` / pending verification flow).
3. **Atomic Allowlist Claim:** Inside `prisma.$transaction`, create the `User` and call `markAllowlistRegistered({ allowlistId, userId }, tx)` so an allowlist entry can only be used once.
4. **Member Registration UX Redesign (`5173`):** Update `/join` to explain allowlist-based onboarding clearly without exposing whether arbitrary non-allowlisted emails exist.

---

*Stopped after Phase 2B. Awaiting developer review and approval before Phase 2C.*

# Phase 2C Report: Approved Email Registration & Administrative Member Access Control

- **Project:** AAA College Alumni Platform
- **Branch:** `feature/platform-enhancement`
- **Phase 2A/2B Checkpoint Commit:** `736331a` (`feat: add independent admin portal and email allowlist management`)
- **Phase 2C Working Tree:** Implemented locally and verified; **not committed** (awaiting developer review and approval).

---

## 1. Phase 2A and Phase 2B Git & Dependency Checkpoint

Before beginning Phase 2C implementation:

- Audited `git status` and reviewed the existing `package-lock.json` modifications from prior phases.
- Applied the approved **Option A** minimal workspace lockfile update (`npm install --package-lock-only`), adding only the `"admin"` workspace entry and `"node_modules/college-alumni-admin"` symlink entry without upgrading dependency versions, changing integrity hashes, or modifying resolved tarball URLs.
- Verified backend tests, Prisma schema validation, frontend/admin linting and builds, and `git diff --check`.
- Committed **47 files** (`4,307 insertions`, `61 deletions`) locally on `feature/platform-enhancement` at commit **`736331a`**, preserving all database records and the developer-created administrator, student, and alumni accounts.

---

## 2. Restricted Registration Architecture

Public member registration (`POST /api/auth/register`) is now strictly gated by the PostgreSQL allowlist (`AuthorizedEmail`) and single-use email ownership verification (`EmailVerificationChallenge`).

### Enforcement Guarantees
1. **Allowlist Eligibility Check (`assertEligibleForRegistration` + `checkRegistrationAuthorization`):**
   - Rejects emails that do not exist in `AuthorizedEmail` (`403`).
   - Rejects emails whose allowlist entry is `REVOKED` (`403`).
   - Rejects already-registered allowlist entries or existing active `User` emails (`409`).
   - Rejects `DELETED` or `DENIED` accounts (`403`) so soft-deleted or denied emails cannot re-register or bypass administrative decisions.
2. **Server-Derived Role Assignment:**
   - The public registration schema (`backend/src/routes/auth.routes.js`) uses Zod `.strict()` and **does not accept a `role` field**. Submitting `role` from a client or direct API call fails validation with HTTP `400`.
   - The assigned role (`STUDENT` or `ALUMNI` only) is derived exclusively on the server from `AuthorizedEmail.assignedRole`. Public creation of `ADMIN` or `STAFF` accounts is impossible.
3. **Atomic Registration Transaction (`backend/src/controllers/auth.controller.js`):**
   - Executes `emailVerificationChallenge` single-use claim (`updateMany` where `consumedAt: null`), duplicate user check, live allowlist eligibility recheck (`checkRegistrationAuthorization(email, tx)`), `User.create`, and `markAllowlistRegistered` inside `prisma.$transaction`.
   - Concurrent registration attempts using the same `verificationToken` resolve to exactly **1** created account (`201`) and **1** rejected request (`403`/`409`). If any step fails, the transaction rolls back so the allowlist entry is not marked registered.

---

## 3. Email Ownership Verification & Configuration Requirements

### Implementation (`backend/src/services/registrationVerification.service.js`, `backend/src/services/email.service.js`)
- **Two-Step Endpoints (CSRF + Rate-Limited):**
  - `POST /api/auth/registration/request-otp`: Checks eligibility, enforces a **60-second resend cooldown**, invalidates prior unconsumed challenges for that email, generates a cryptographically random 6-digit OTP (`crypto.randomInt(100000, 1000000)`), stores its HMAC-SHA256 hash (`challengeId:code` keyed by `env.JWT_SECRET`), and sets a **10-minute expiration** (`OTP_TTL_MS`).
  - `POST /api/auth/registration/verify-otp`: Enforces **5 maximum failed attempts** (`MAX_OTP_ATTEMPTS`, returning HTTP `429` once exhausted), validates expiration, compares hashes using `crypto.timingSafeEqual`, issues a single-use 32-byte verification token stored as a SHA-256 digest (valid for 15 minutes), and returns `{ verified: true, verificationToken, assignedRole }`.
  - Also updated `backend/src/middleware/rateLimit.js` so each `rateLimit()` instance maintains its own isolated bucket `Map`, preventing OTP attempts and login/register attempts from colliding in a single shared bucket while keeping all configured route limits intact.
- **No Secret Leakage:** OTP codes and raw verification digests are never persisted in plaintext and are never returned by HTTP APIs or embedded in frontend code.

### Email Provider Configuration Requirements
- **Current Environment Status:** No SMTP / transactional email SDK is installed or configured in `backend/package.json` or `backend/.env`.
- **Development Behavior:** In `NODE_ENV=development`, `sendRegistrationVerificationEmail` logs the 6-digit verification code to the backend stdout (`[DEV EMAIL VERIFICATION] To: <email> | Code: <6-digit> | Expires: <ISO>`). Automated Node tests use an in-process observer (`setDevOtpObserver`).
- **Production Safety Block:** If `NODE_ENV === 'production'`, `sendRegistrationVerificationEmail` throws HTTP `503` (`Email verification delivery is not configured for production...`) rather than falling back to console logging or bypassing verification.
- **Required Next Step Before Production:** Configure a real email provider (e.g., SMTP via `nodemailer`, Amazon SES, Resend, or Postmark) and credentials in environment variables, then update `backend/src/services/email.service.js` to dispatch via that provider.

---

## 4. Database Migrations

Applied an additive Prisma migration (preserving all 4 prior migrations and all existing database records):

- **Migration:** `backend/prisma/migrations/20261220150000_phase2c_registration_access_control/migration.sql`
- **Schema Changes (`backend/prisma/schema.prisma`):**
  - Added `enum AccountStatus { ACTIVE DENIED DELETED }`.
  - Extended `User` with:
    - `accountStatus` (`AccountStatus @default(ACTIVE)`)
    - `emailVerifiedAt`
    - `accessDeniedAt`, `accessDeniedReason`, `accessDeniedById` (+ relation to `User`)
    - `accessRestoredAt`, `accessRestoredById` (+ relation to `User`)
    - `deletedAt`, `deletedReason`, `deletedById` (+ relation to `User`)
    - Index `@@index([accountStatus, role, createdAt])`
  - Added `model EmailVerificationChallenge` (`id`, `email`, `purpose`, `codeHash`, `verificationToken`, `attempts`, `maxAttempts`, `expiresAt`, `verifiedAt`, `consumedAt`, `lastSentAt`, `createdAt`, with index on `[email, purpose, expiresAt]`).

---

## 5. Student and Alumni Registration Workflows (`frontend/src/pages/AuthPage.jsx`)

Updated the member Create Account experience while preserving existing college branding, layout, typography, password strength indicator, and light/dark themes:

1. **Step 1 (`1. Email Check`):** User enters college email -> calls `/api/auth/csrf` + `POST /api/auth/registration/request-otp`. Displays specific user-facing messages for unauthorized email (`403`), revoked access (`403`), existing account (`409`), resend cooldown / rate limits (`429`), and delivery errors (`503`).
2. **Step 2 (`2. Verify Code`):** User enters 6-digit verification code (with 60-second resend countdown and option to switch email) -> calls `POST /api/auth/registration/verify-otp`.
3. **Step 3 (`3. Profile & Password`):** Displays the **assigned role (`Student` or `Alumni`) read-only** (`Assigned by administration · Cannot be changed`). User enters full name, optional department/graduation year/headline, and creates/confirms password -> calls `register(...)` (`POST /api/auth/register`) -> sets authenticated HTTP-only session cookies and redirects to `/dashboard`.

---

## 6. Automatic Alumni Authorization

- Inside `POST /api/auth/register` (`backend/src/controllers/auth.controller.js`), newly registered allowlist accounts with `assignedRole === 'ALUMNI'` are created with `alumniVerified: true`, `canPublish: true`, and `emailVerifiedAt` set from the verified challenge.
- These allowlist-verified alumni can immediately create community posts (`POST /api/posts`) without manual staff approval, while staff moderation and post reporting workflows (`reportPost`, `reviewReport`, `deletePost`) remain intact.
- Legacy alumni accounts created prior to the allowlist system are **not** automatically verified (`alumniVerified` remains unchanged).

---

## 7. Member Access Denial, Restoration, Soft-Delete & Session Invalidation

### Backend Controller & Middleware (`backend/src/controllers/adminMembers.controller.js`, `backend/src/middleware/auth.js`)
- **`ADMIN`-only Routes (`backend/src/routes/admin.routes.js`):** Mounted behind `authenticateAdmin` + `requireAdminCsrf`:
  - `GET /api/admin/members/:userId` — Full member profile detail, `accountOrigin` (`ALLOWLIST` vs `LEGACY`), active session count, content counts, and denial/deletion audit trail.
  - `PATCH /api/admin/members/:userId/deny` — Requires reason (5–500 chars); sets `accountStatus: 'DENIED'`, audit fields, and atomically revokes all active `AuthSession` records (`revokedAt: now`).
  - `PATCH /api/admin/members/:userId/restore` — Only allowed when `accountStatus === 'DENIED'` (returns `409` for `DELETED`); sets `accountStatus: 'ACTIVE'` and restoration audit fields without un-revoking prior sessions (requires fresh login).
  - `PATCH /api/admin/members/:userId/delete` — Soft-delete requiring reason (5–500 chars); sets `accountStatus: 'DELETED'`, audit fields, and atomically revokes all active `AuthSession` records (`revokedAt: now`). Preserves all historical posts, comments, likes, connections, mentorships, and messages in PostgreSQL.
- **Privileged Account Protection:** `assertManageableMember` rejects operations targeting `ADMIN` or `STAFF` accounts with HTTP `403`.
- **Real-Time Session & Token Enforcement:**
  - `authenticate` (`backend/src/middleware/auth.js`) validates `AuthSession` (`!revokedAt && expiresAt > now`) and `user.accountStatus === 'ACTIVE'` on every protected member request (`401` immediately when session is revoked, `403` for `DENIED`/`DELETED`).
  - `/api/auth/login` rejects `DENIED` (`403`) and `DELETED` (`403`).
  - `/api/auth/refresh` and `/api/auth/me` reject revoked sessions and non-`ACTIVE` users (`401`).
  - Directory/discovery controllers (`public.controller.js`, `profile.controller.js`, `network.controller.js`) filter out non-`ACTIVE` accounts.

### Admin Portal Member Management UI (`admin/src/pages/MembersPage.jsx`)
- Upgraded Students and Alumni pages with search (name, email, department), account status filter (`ACTIVE`, `DENIED`, `DELETED`), table columns for `Full Name`, `Email Address`, `Role`, `Department`, `Account Origin`, `Registered`, `Account Status`, and `Actions`.
- Added **View Profile** panel, **Deny Access** confirmation dialog (with required reason), **Restore Access** confirmation dialog (clarifying fresh login requirement), and **Delete** soft-delete confirmation dialog (displaying target name and email, explaining data preservation and re-registration block, and requiring a deletion reason).

---

## 8. Admin Dashboard & UI Updates

- **`admin/src/pages/DashboardPage.jsx` & `backend/src/controllers/admin.controller.js`:**
  - Updated `/api/admin/metrics` and dashboard cards to display:
    - Allowlist metrics: `Authorized Student Emails`, `Authorized Alumni Emails`, `Awaiting Registration`, `Registered Authorized Members`.
    - Account & activity metrics: `Registered Members`, `Active Students`, `Active Alumni` (noting pending legacy verification), `Access-Denied Members`, `Deleted Members`, `Legacy Accounts`, `Staff & Admins`, `Community Posts`, `Jobs & Internships`, `Events`, `Publishing Requests`, `Open Reports`.
  - Removed outdated `"Phase 2C pending"` placeholder text across `DashboardPage.jsx` and `EmailAccessPage.jsx`.

---

## 9. Legacy Account Handling & Migration Policy

- Existing accounts created before Phase 2B/2C (`allowlistEntry: null`) are preserved untouched, labeled **`Legacy`** in admin member views, and counted separately as `legacyAccounts` on the Dashboard.
- **Current Authentication Behavior:** Legacy accounts with `accountStatus: 'ACTIVE'` can still sign in via `POST /api/auth/login` using their existing password hashes; legacy `ALUMNI` accounts retain their existing manual `alumniVerified` flag.
- **Proposed Migration Policy (Requires Administrator Approval):**
  1. Audit all active legacy accounts in the Admin Portal (`Legacy` badge).
  2. Either batch-link approved legacy accounts to `AuthorizedEmail` records (`status: ACTIVE`, `registeredUserId` set, preserving existing verification state) or schedule a deadline after which unlinked legacy accounts require email-ownership re-verification (`EmailVerificationChallenge`) before continued login.

---

## 10. Files Modified and Created

### Modified
- `backend/prisma/schema.prisma`
- `backend/src/controllers/admin.controller.js`
- `backend/src/controllers/auth.controller.js`
- `backend/src/controllers/network.controller.js`
- `backend/src/controllers/profile.controller.js`
- `backend/src/controllers/public.controller.js`
- `backend/src/middleware/auth.js`
- `backend/src/middleware/rateLimit.js`
- `backend/src/routes/admin.routes.js`
- `backend/src/routes/auth.routes.js`
- `backend/tests/phase1a.regressions.test.js`
- `backend/tests/phase2a.adminAuth.test.js`
- `frontend/src/pages/AuthPage.jsx`
- `frontend/src/styles/application.css`
- `admin/src/pages/DashboardPage.jsx`
- `admin/src/pages/EmailAccessPage.jsx`
- `admin/src/pages/MembersPage.jsx`

### Created
- `backend/prisma/migrations/20261220150000_phase2c_registration_access_control/migration.sql`
- `backend/src/controllers/adminMembers.controller.js`
- `backend/src/services/email.service.js`
- `backend/src/services/registrationVerification.service.js`
- `backend/tests/phase2c.registration.test.js`
- `backend/tests/phase2c.accessControl.test.js`
- `docs/PHASE_2C_REGISTRATION_AND_ACCESS_CONTROL_REPORT.md`

---

## 11. Verification Results

All automated checks were executed after the final code/test edit; `npm --workspace backend run db:deploy` and `db:generate` were verified when applying the migration (`5` total migrations applied, `Database schema is up to date`).

| Check | Result | Scope & Details |
| --- | --- | --- |
| `npm --workspace backend test` | **Passed (14/14)** | Includes Phase 1A, 2A, 2B, and Phase 2C suites (`phase2c.registration.test.js` + `phase2c.accessControl.test.js`). Covers allowlist enforcement, OTP expiration/attempt caps, role tampering rejection, concurrency race, auto alumni auth + post creation, immediate session/token revocation on deny, restore + fresh login, soft-delete + data preservation + re-registration block, `ADMIN`/`STAFF` protection, CSRF, and metrics. Synthetic test records cleaned up via `finally`. |
| `npm --workspace backend run db:validate` | **Passed** | `schema.prisma` valid. |
| `npm run lint` | **Passed** | Frontend ESLint zero errors/warnings. |
| `npm run lint:admin` | **Passed** | Admin ESLint zero errors/warnings. |
| `npm --workspace frontend run build` | **Passed** | Built 2,334 modules cleanly (`dist/`). |
| `npm run build:admin` | **Passed** | Built 2,308 modules cleanly (`dist/`). |
| `git diff --check` | **Passed** | Zero whitespace errors. |
| Live Browser Verification | **Passed (Edge CDP)** | Interactive `chrome-devtools` MCP could not connect because Chrome remote debugging (`chrome://inspect/#remote-debugging`) was not active on this machine. Equivalent live browser verification ran via headless Microsoft Edge (`msedge.exe` CDP) against live `5000`, `5173`, `5175` servers using temporary synthetic accounts (cleaned up immediately afterward): verified `/join` Steps 1–3, unlisted email error message, OTP verification, read-only role badge, redirect to `/dashboard`, admin login, updated Dashboard cards, Email Access notice, Students `View Profile`, `Deny Access`, `Restore Access`, soft `Delete` confirmation & status, light/dark theme toggle, zero Vite DevTools launcher, zero console errors, and zero page exceptions. |

### Database Preservation Check
Post-cleanup PostgreSQL group counts matched baseline records exactly (`2 ADMIN`, `5 STUDENT`, `1 STAFF`, `2 ALUMNI` — all `ACTIVE`; `3` allowlist entries; `0` verification challenges).

---

## 12. Remaining Security & Environment Limitations

1. **Email Delivery Provider Not Configured:** Production mode intentionally rejects registration OTP dispatch with HTTP `503` until an SMTP/transactional email provider is configured in `email.service.js`.
2. **Legacy Account Login Access:** Pre-allowlist legacy accounts remain `ACTIVE` and able to log in until an administrator reviews or migrates them under the policy in Section 9.
3. **Cloudinary Upload Permissions:** Still deferred per prior project scope.
4. **Admin Portal Content Modules:** Students, Alumni, Email Access, Dashboard, and Login are live; Community Posts, Jobs/Internships, Events, and Settings remain scoped per Phase 2A/2B architecture.

---

## 13. Manual Testing Instructions

1. Start all three applications:
   ```powershell
   npm run dev:all
   ```
2. **Authorize Email in Admin Portal (`http://localhost:5175`):**
   - Sign in with your administrator account -> open **Email Access Management** -> click **Grant Email Access** -> select **Student** or **Alumni** -> enter a test email address -> confirm.
3. **Test Restricted Member Onboarding (`http://localhost:5173/join`):**
   - First try an unauthorized email -> confirm it is rejected with an authorization message.
   - Enter the newly authorized email -> submit **Send verification code** -> read the 6-digit code logged in the backend terminal (`[DEV EMAIL VERIFICATION] To: ... | Code: ...`).
   - Enter the 6-digit code -> verify the read-only **Assigned Role** matches what you granted -> complete name/password -> submit and verify redirect to `/dashboard` (and immediate post creation if Alumni).
4. **Test Member Access Control (`http://localhost:5175`):**
   - Open **Students** or **Alumni** -> click **View Profile** -> test **Deny Access** (confirm logged-in member tab gets rejected on next API action / login) -> **Restore Access** (confirm fresh login works) -> **Delete** (confirm soft-delete notice displays name/email, blocks login/restore/re-registration, and preserves posts).

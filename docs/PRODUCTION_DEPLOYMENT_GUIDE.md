# Production Deployment Guide: Vercel, Render & Neon PostgreSQL

This guide covers deploying the **AAA College Alumni Platform** safely across **Neon PostgreSQL**, **Render** (Express + Prisma backend), and **Vercel** (React + Vite frontend) from the repository root/workspaces without enabling insecure development authentication bypasses.

> **Important Security Note:** Production registration (`POST /api/auth/register`) currently requires an approval/verification decision before opening to the public (see [Section 5](#5-production-authentication-and-registration-blockers)). Existing provisioned accounts can sign in immediately via `/api/auth/login`.

---

## 1. Architecture Overview

- **Frontend (Vercel):** Static Vite SPA built from `frontend/`. Requests to `/api/*` go to the same Vercel origin (`VITE_API_URL=/api`) and are proxied via [`frontend/vercel.json`](../frontend/vercel.json) to the Render backend.
- **Same-Origin Cookie & CSRF Compatibility:** Because [`backend/src/controllers/auth.controller.js`](../backend/src/controllers/auth.controller.js) issues `httpOnly`, `SameSite=Strict`, `Secure` cookies (`accessToken`, `refreshToken`) alongside a JS-readable `csrfToken` cookie, routing API requests through Vercel `/api/:path*` rewrites keeps cookies first-party / same-origin in the browser rather than failing cross-site between `*.vercel.app` and `*.onrender.com`.
- **Database (Neon PostgreSQL):** Managed PostgreSQL database accessed via Prisma (`backend/prisma/schema.prisma`) with additive migrations in `backend/prisma/migrations/`.
- **Media Storage (Cloudinary):** Signed image and video uploads handled by the Render backend using your Cloudinary account credentials.

---

## 2. Step 1 — Neon PostgreSQL Setup

1. Create a free/paid project in Neon (`PostgreSQL 16/17`).
2. Copy the PostgreSQL connection string with SSL enabled:
   ```text
   postgresql://YOUR_NEON_USER:YOUR_NEON_PASSWORD@YOUR_NEON_HOST/neondb?sslmode=require
   ```
   - Use a direct (non-PgBouncer) Neon connection string for `DATABASE_URL` when running `prisma migrate deploy` on Render, or ensure `pgbouncer=true` is omitted during migration commands.
   - Never commit the real connection string to Git.

---

## 3. Step 2 — Render Backend Deployment

You can deploy via [`render.yaml`](../render.yaml) (Blueprint) or manually create a **Web Service** in Render pointing to your GitHub repository (`main` branch).

### Render Service Configuration

- **Root Directory:** *(leave blank / repository root so `package-lock.json` and workspaces resolve cleanly)*
- **Runtime:** Node
- **Build Command:**
  ```bash
  npm ci --include=dev && npm --workspace backend run db:generate && npm --workspace backend run db:deploy
  ```
  - `--include=dev` is required so the `prisma` CLI (`devDependency` of `backend`) is available when `NODE_ENV=production` is set during builds.
- **Start Command:**
  ```bash
  npm --workspace backend run start
  ```
- **Health Check Path:** `/api/health` (verifies Express and `SELECT 1` database connectivity).

### Render Environment Variables

Refer to [`backend/.env.production.example`](../backend/.env.production.example) (placeholders only — never commit real values):

| Variable | Value / Guidance |
| --- | --- |
| `NODE_ENV` | `production` |
| `PORT` | Assigned by Render (or `10000`) |
| `FRONTEND_URL` | `https://YOUR_VERCEL_APP.vercel.app` (exact primary Vercel origin, no trailing slash) |
| `CORS_ORIGINS` | Optional comma-separated additional exact `https://` origins (e.g. custom domain) |
| `ENABLE_ADMIN_PORTAL` | `false` |
| `REGISTRATION_MODE` | `direct` *(enables direct Student, Alumni, and Staff registration matching localhost without email OTP/allowlist; set `allowlist` to enforce college allowlist + OTP)* |
| `ALLOW_DEV_REGISTRATION_WITHOUT_OTP` | `false` *(blocked by `validateEnv` if `true` in production)* |
| `TRUST_PROXY` | `1` *(enables `app.set('trust proxy', 1)` in production so rate limiting uses client IPs behind Render's TLS proxy)* |
| `DATABASE_URL` | Neon PostgreSQL connection string (`?sslmode=require`) |
| `JWT_SECRET` | Cryptographically random 32+ character string (`openssl rand -hex 32`) |
| `JWT_REFRESH_SECRET` | A **different** random 32+ character string |
| `JWT_EXPIRES_IN` | `1h` |
| `CLOUDINARY_CLOUD_NAME` | Your Cloudinary cloud name |
| `CLOUDINARY_API_KEY` | Your Cloudinary API key |
| `CLOUDINARY_API_SECRET` | Your Cloudinary API secret |

> **Important Note on Media Upload Sizes:** Render routes large image/video `multipart/form-data` uploads through `multer` temporary files cleaned up immediately after streaming to Cloudinary. Note that Vercel `/api/:path*` proxy rewrites work cleanly for JSON APIs, auth, and images, while large video uploads (up to `30 MB`) may hit platform proxy/timeout limits depending on Vercel plan behavior and should be tested after deployment.

---

## 4. Step 3 — Vercel Frontend Deployment

1. Before creating the Vercel deployment, update the `/api/:path*` destination URL in [`frontend/vercel.json`](../frontend/vercel.json) to match your actual Render Web Service URL:
   ```json
   {
     "source": "/api/:path*",
     "destination": "https://YOUR_ACTUAL_RENDER_SERVICE.onrender.com/api/:path*"
   }
   ```
   Keep the catch-all SPA fallback rewrite second so direct navigation/page reloads on `/dashboard`, `/alumni`, `/events`, `/jobs`, `/messages`, `/profile/:id`, `/login`, and `/join` resolve to `/index.html`:
   ```json
   {
     "source": "/(.*)",
     "destination": "/index.html"
   }
   ```
2. Import your GitHub repository in Vercel:
   - **Root Directory:** `frontend`
   - **Framework Preset:** `Vite`
   - **Build Command:** `npm run build`
   - **Output Directory:** `dist`
3. Set Vercel Environment Variables (see [`frontend/.env.production.example`](../frontend/.env.production.example)):
   - `VITE_API_URL=/api`
4. Deploy and copy your live `https://YOUR_VERCEL_APP.vercel.app` URL back into Render's `FRONTEND_URL` environment variable.

---

## 5. Production Authentication and Registration Configuration

- **Existing Member Login (`/login`):** Ready for production across `STUDENT`, `ALUMNI`, and `STAFF` roles, preserving account-status enforcement (`ACTIVE`, `DENIED`, `DELETED`), `httpOnly` JWT cookies, refresh rotation, and CSRF validation.
- **Direct Registration (`REGISTRATION_MODE=direct`):** Setting `REGISTRATION_MODE=direct` in Render environment variables explicitly enables direct self-selected **Student**, **Alumni**, and **Staff** registration matching `localhost` without changing `NODE_ENV` to `development` or enabling `ALLOW_DEV_REGISTRATION_WITHOUT_OTP`. Public `ADMIN` registration remains rejected (`400`), student accounts remain read-only (`canPublish: false`), and self-registered accounts remain unverified (`alumniVerified: false`).
- **Switchable Allowlist + OTP Mode (`REGISTRATION_MODE=allowlist`):** If stricter institutional email allowlist + OTP gating is desired later, set `REGISTRATION_MODE=allowlist` in Render (requires configuring a production email provider inside [`backend/src/services/email.service.js`](../backend/src/services/email.service.js) and populating `AuthorizedEmail`).

---

## 6. Post-Deployment Verification Checklist

1. Confirm `GET https://YOUR_VERCEL_APP.vercel.app/api/health` returns `200` with `"database": "connected"`.
2. Open `/alumni`, `/events`, `/jobs`, and refresh the browser directly on each URL to confirm zero `404` SPA errors.
3. Verify login sets `csrfToken` cookie on your Vercel domain and authenticated routes (`/dashboard`, `/messages`, profile picture upload, likes/saves) persist across reloads.
4. Confirm `/api/admin/metrics` returns `404` (`ENABLE_ADMIN_PORTAL=false`) and `POST /api/auth/register` cannot register `ADMIN` or use local dev bypasses in production.

# Phase 1A Implementation & Verification Report

**Date:** 2026-12-20
**Scope:** Phase 1A — Critical Bug Fixes & Security Improvements (per `docs/PROJECT_ANALYSIS.md`)

---

## 1. Bugs & Security Issues Fixed

1. **`toggleLike` HTTP 500 crash & non-atomic notification (`backend/src/controllers/posts.controller.js`)**
   - `prisma.post.findUnique` omitted `authorId`, causing `prisma.notification.create` (`recipientId: undefined`) to fail with HTTP `500` after persisting the `Like` row.
   - Added `authorId: true` to `select`, wrapped `tx.like.create` and conditional `tx.notification.create` (`post.authorId !== req.user.sub`) in `prisma.$transaction(...)`, preserved `P2002` duplicate-key handling, and used `prisma.like.deleteMany({ where: { postId: post.id, userId: req.user.sub } })` for idempotent unlikes.
2. **Invalid `category` query HTTP 500 (`backend/src/routes/posts.routes.js`, `backend/src/controllers/posts.controller.js`)**
   - Added `listPostsSchema` validation using Prisma's `PostCategory` enum (`Object.values(PostCategory)`) with empty-string normalization (`""` treated as omitted) in `posts.routes.js`.
   - Added a defensive `validPostCategories.has(category)` check in `listPosts` throwing `AppError('Invalid post category', 400)`.
3. **Missing CSRF protection on image upload (`backend/src/routes/media.routes.js`)**
   - Inserted `requireCsrf` between `authenticate` and `imageUpload.single('image')` on `POST /api/media/images` so forged requests are rejected with `403` before Multer buffers file uploads.
4. **Unsafe non-HTTP(S) URL acceptance (`backend/src/utils/validation.js`, `backend/src/routes/profile.routes.js`, `backend/src/routes/opportunities.routes.js`)**
   - Added `isHttpUrl` and `httpUrlSchema(maxLength)` enforcing `http:` or `https:` protocol via `new URL(value)`.
   - Applied `httpUrlSchema` to `website`, `profileImageUrl`, and `coverImageUrl` in `profile.routes.js` (`.nullable().optional()`) and to `registrationUrl` and `applicationUrl` in `opportunities.routes.js` (`.optional()`).
5. **Hardcoded `0 connections` on Dashboard (`frontend/src/pages/DashboardPage.jsx`)**
   - Replaced hardcoded `0` in `.profile-summary__footer` with a live `GET /api/network/connections` fetch tracking `connectionState` (`userId`, `count`, `error`).
   - Renders `Loading…` while loading, `Connections unavailable` on fetch failure, and the real count (`N connection` / `N connections`) on success.
6. **Stale Connect button state on Profile (`frontend/src/pages/ProfilePage.jsx`)**
   - Updated `connect()` to store the returned relationship (`{ id, status, senderId }`) in `profile.relationship` and added `connecting` disabled/label state (`Requesting...` → `Requested`).
7. **Broken `CONNECTION_REQUEST` notification navigation (`frontend/src/pages/NotificationsPage.jsx`)**
   - Updated `routeFor(item)` so `CONNECTION_REQUEST` navigates to `/profile/${item.actor.id}` (where incoming requests show Accept/Decline controls), falling back to `/dashboard` if `actor?.id` is unavailable.

---

## 2. Files Modified & Created

### Modified
- `backend/src/controllers/posts.controller.js`
- `backend/src/routes/posts.routes.js`
- `backend/src/routes/media.routes.js`
- `backend/src/routes/profile.routes.js`
- `backend/src/routes/opportunities.routes.js`
- `frontend/src/pages/DashboardPage.jsx`
- `frontend/src/pages/ProfilePage.jsx`
- `frontend/src/pages/NotificationsPage.jsx`

### Created
- `backend/src/utils/validation.js`
- `backend/tests/phase1a.regressions.test.js`
- `docs/PHASE_1A_REPORT.md`

### Preserved Untouched
- Existing modified `package-lock.json`
- `backend/prisma/schema.prisma` and all three migrations
- `.env` / `.env.example` files, Docker configuration, and Cloudinary credentials/permissions

---

## 3. Automated Test & Build Results

All commands were executed **after** the final code edit:

| Command | Result | Details |
| --- | --- | --- |
| `npm --workspace backend test` | **Passed (7/7)** | 2 existing image-signature tests + 5 new Phase 1A regression test blocks (`isHttpUrl`, `toggleLike`, `listPosts` category validation, `/api/media/images` CSRF, profile/event/job HTTP/HTTPS URL validation; Prisma delegates stubbed cleanly in unit/route tests). |
| `npm --workspace backend run db:validate` | **Passed** | `Prisma schema loaded from prisma\schema.prisma` — valid. |
| `npm run lint` | **Passed** | ESLint on `frontend/` returned 0 errors and 0 warnings. |
| `npm --workspace frontend run build` | **Passed** | Vite production build (`dist/`) succeeded in 2.23s (`2332 modules transformed`). |

---

## 4. Local Runtime Verification Results (Real Express + PostgreSQL 17)

Executed an isolated runtime verification script (outside the repository, cleaned up afterwards) against an ephemeral Express instance connected to local PostgreSQL (`port 5433`) using two synthetic `STUDENT` accounts (`canPublish` temporarily enabled on User A via Prisma, then both accounts cascade-deleted in `finally`):

| Scenario | Verified Outcome |
| --- | --- |
| `GET /api/health` | `200 OK` (`database: 'connected'`) |
| `POST /api/auth/register` (2 synthetic accounts) | `201 Created` for both |
| `POST /api/posts` (User A) | `201 Created` |
| `GET /api/posts?category=BOGUS` | `400 Bad Request` |
| `GET /api/posts?category=NORMAL` | `200 OK` |
| `POST /api/posts/:id/likes` (User B likes User A's post) | `200 OK` (`liked: true`) + `1` `POST_INTERACTION` notification created for User A |
| `POST /api/posts/:id/likes` (User B unlikes) | `200 OK` (`liked: false`) |
| `POST /api/posts/:id/likes` (User A self-likes) | `200 OK` (`liked: true`) + `0` self-notifications created |
| `POST /api/media/images` without CSRF token | `403 Forbidden` |
| `POST /api/media/images` with CSRF token & no file | `400 Bad Request` (`An image file is required`) |
| `PATCH /api/profiles/me` (`javascript:alert(1)` vs `https://example.edu`) | `400 Bad Request` vs `200 OK` |
| `POST /api/network/connections/:a` + `GET /api/notifications` | `201 Created`; `CONNECTION_REQUEST` notification `actor.id` matches User B |
| `GET /api/network/connections` before vs after `PATCH .../respond` (`ACCEPTED`) | `0` connections → `200 OK` → `1` connection |
| Cleanup (`prisma.user.deleteMany`) | All synthetic users and cascaded records removed |

### Untested / Not Verified in Browser UI
- **Interactive Browser Rendering of Frontend Changes:** `DashboardPage.jsx`, `ProfilePage.jsx`, and `NotificationsPage.jsx` were verified via ESLint (`npm run lint`) and Vite production build (`npm --workspace frontend run build`), and their backing backend endpoints were verified in live HTTP + PostgreSQL tests above; however, interactive click-through in a live browser session was **not** executed during this step.
- **Cloudinary Live Image Upload (`POST /api/media/images` with valid file):** Intentionally deferred; the shared Cloudinary API key still returns HTTP `403` (`actions=["create"]`) as previously diagnosed.

---

## 5. Remaining Known Issues (Out of Phase 1A Scope)

- **UI/UX & Branding (Next Phase):** `"Northstar Alumni"` placeholder branding, undersized `8px`–`12px` typography, native `window.prompt()`/`window.confirm()` dialogs, and LinkedIn-style authenticated navigation/layout improvements remain for the upcoming UI/UX phase.
- **Missing UI Workflows:** Dedicated `/network` connections page, `/settings` page, event/job creation & registration UIs, post media attachment in `POST /api/posts`, and searchable staff user management UI (`GET /api/admin/users`).
- **Backend Minor Gaps:** `network.controller.js` reverse-direction duplicate `Connection` edge case after `REJECTED`; `listPosts` fetching all `likes` userIds instead of filtering by `req.user.sub`; `createPermissionRequest` not restricting to `STUDENT`.
- **Cloudinary & Dependencies:** Cloudinary upload permissions (`403`) and `npm audit` major-version advisories (`zod` v4, `prisma` v7) remain deferred to their planned later phases.

---

*Phase 1A complete. Stopped and awaiting your approval before starting the branding and UI/UX development phase.*

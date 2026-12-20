# Phase 3B Report: Community Experience, Profile Pictures, Responsive Design, Opportunity Integration, and Private Messaging

- **Branch:** `feature/platform-enhancement`
- **Applications verified:** Member frontend (`http://localhost:5173`), Independent Admin Portal (`http://localhost:5175`), Shared Express API (`http://localhost:5000`), PostgreSQL 17 (`5433`)
- **Commit policy:** Uncommitted working tree changes ready for developer review and approval (nothing committed or pushed).

---

## 1. Profile Picture Implementation

Active authenticated students and alumni can upload, preview/crop, replace, or remove their own profile pictures backed by Cloudinary:

- **Upload middleware & validation (`backend/src/middleware/imageUpload.js`):** Added `avatarUpload` using memory storage with `5 MB` file-size enforcement and magic-byte image inspection via `detectImageBuffer` (JPG, JPEG, PNG, WebP).
- **Cloudinary service (`backend/src/services/cloudinary.service.js`):** Extended `uploadImageBuffer(buffer, folder)` to accept target Cloudinary folders (`alumni-platform/avatars` for profile pictures) and `deleteCloudinaryAsset(publicId, resourceType)` with `invalidate: true`.
- **Profile API (`backend/src/routes/profile.routes.js`, `backend/src/controllers/profile.controller.js`):**
  - `POST /api/profiles/me/avatar`: Enforces `authenticate`, `requireCsrf`, and `avatarLimiter` (`20` uploads per `15` minutes). Validates binary content, uploads to Cloudinary, saves `profileImageUrl` and `profileImagePublicId` on `req.user.id`, and safely cleans up the previous Cloudinary asset if replaced.
  - `DELETE /api/profiles/me/avatar`: Enforces `authenticate` and `requireCsrf`, clears `profileImageUrl` / `profileImagePublicId` on `req.user.id`, and removes the prior Cloudinary asset when present.
  - Authorization guarantees a user can only update or remove their own avatar (`req.user.id`).
- **Frontend UI & cross-page sync (`frontend/src/pages/ProfilePage.jsx`):**
  - Added camera edit control (`.profile-avatar-edit`) over the profile avatar that opens a crop/zoom modal (`1.0x`–`2.0x` range zoom inside an HTML Canvas export to square PNG before upload), local preview, upload progress feedback, and **Save picture** / **Remove picture** actions.
  - Synchronizes updated `profileImageUrl` immediately into `AuthContext` (`setUser`) and reflects consistently across `PrimaryNavigation.jsx` (top navbar avatar), `DashboardPage.jsx` (profile card + composer header), `PostCard.jsx` (post author + comment author avatars), `DirectoryPage.jsx` (Alumni directory cards), `ProfilePage.jsx`, `ConnectionsPage` / `MentorshipPage.jsx`, `MessagesPage.jsx`, `NotificationsPage.jsx`, and the Admin Portal `MembersPage.jsx` directory (via `profileImageUrl` in `backend/src/controllers/admin.controller.js` `listUsers`).

---

## 2. Responsive Design Changes

Audited and refined layouts across mobile (`320px`, `375px`, `390px`), tablet (`768px`), and desktop (`1024px`, `1280px`, `1440px`, `1920px`) breakpoints (`frontend/src/index.css`, `frontend/src/styles/landing.css`, `frontend/src/styles/application.css`):

- **Sticky header vs. dashboard heading overlap fix:** Added scroll-to-top on route navigation (`MainLayout.jsx`) and `scroll-padding-top: 88px` (`index.css`), preventing `.dashboard-heading` from scrolling behind the sticky `.site-header`. Verified `headerOverlapOk: true` at all 8 tested viewports.
- **Horizontal overflow prevention:** Applied `overflow-x: clip` and `min-width: 0` across flex/grid containers, plus `.container` adjustments at `max-width: 700px` and `max-width: 400px`.
- **Responsive navigation (`landing.css`, `PrimaryNavigation.jsx`):** `1180px` breakpoint collapses desktop links into an accessible mobile menu drawer while keeping desktop navigation links single-line (`white-space: nowrap`).
- **Feed & chat responsiveness (`application.css`):**
  - Below `900px`, `.feed-column` uses `order: -1` so the community feed renders before sidebar modules.
  - At `max-width: 768px`, `.messages-shell` switches from two columns (`290px 1fr`) to a dedicated single-pane conversation list view or active thread view with `.messages-back` navigation.
  - Fixed `.conversation-item > span:not(.avatar)` so `<Avatar />` circular sizing (`flex: 0 0 auto`) never stretches horizontally inside conversation list rows.
- **Home page & branding preserved:** Kept the existing AAA College crest, campus hero photograph (`frontend/public/images/aaa.webp`), institutional palette, and light/dark themes intact.

---

## 3. Navigation Transition Improvements

- Added lightweight `page-enter` (`200ms ease-out`) transitions (`frontend/src/index.css`) across member routes including `SavedPostsPage.jsx` and `NotificationsPage.jsx`, `modal-enter` (`160ms ease-out`) on dialogs, button lift/press micro-transitions (`--motion-fast: 140ms`), and skeleton shimmer loading states (`components.css`).
- Preserved `@media (prefers-reduced-motion: reduce)` (`animation-duration: .01ms !important`, `transition-duration: .01ms !important`, `scroll-behavior: auto !important`), verified in headless Edge via `Emulation.setEmulatedMedia`.

---

## 4. Community Feed Redesign

- **Dashboard header & layout (`frontend/src/pages/DashboardPage.jsx`):** Removed the bulky inline composer card and student permission request form from the top of the feed. Replaced them with a clean compact header containing role indicator, **Messages** shortcut, and **+ Create Post** action (for members with posting permission) or a compact **Request posting access** button (for restricted students).
- **Enhanced LinkedIn-inspired `PostCard` (`frontend/src/components/feed/PostCard.jsx`):** Displays author avatar, role badge, timestamp, category pill, text content, multi-image responsive gallery + lightbox viewer, non-autoplay video player (`preload="none"` + signed Cloudinary poster), structured linked **Event** / **Job** / **Internship** opportunity summary card with deep links (`View in Events ->` / `View in Jobs ->`), plus likes, comments (with commenter avatars), save, edit, delete, and report actions.

---

## 5. Create Post Modal Implementation

- Clicking **+ Create Post** on `DashboardPage.jsx` opens a responsive accessible `Modal` dialog hosting the full post composer:
  - Preserves all Phase 3A media upload capabilities (up to `4` images `<= 5 MB` each or `1` video `<= 30 MB`, `<= 60s`, preview cards, per-item upload progress, remove action, duplicate submit protection).
  - Supports categories (`GENERAL`, `JOB`, `INTERNSHIP`, `EVENT`, `WEBINAR`, `ANNOUNCEMENT`), external links, and dynamic structured metadata inputs when selecting `EVENT`, `JOB`, or `INTERNSHIP`.
- Students without publishing permission open the permission request form inside a compact `Modal`, preserving existing student publishing restrictions on both client and server.

---

## 6. Root Cause of Missing Events and Jobs

Inspection of the database and backend controllers identified why categorized alumni posts previously failed to appear on the `/events` and `/jobs` pages:

- `createPost` in `backend/src/controllers/posts.controller.js` inserted rows only into the `Post` table (e.g., `category: 'EVENT' | 'JOB' | 'INTERNSHIP'`).
- Public listing endpoints (`GET /api/public/events` and `GET /api/public/jobs` in `backend/src/controllers/public.controller.js`) queried strictly from the separate `Event` and `Job` tables.
- Live PostgreSQL inspection confirmed `3` categorized `Post` rows (`1 JOB`, `1 INTERNSHIP`, `1 EVENT`) existed alongside `0` `Event` rows and `0` `Job` rows.

---

## 7. Events, Jobs, and Internships Integration

- **Transactional synchronized creation (`backend/src/controllers/posts.controller.js`, `backend/src/routes/posts.routes.js`):**
  - When an authorized alumni member publishes an `EVENT` post (providing `eventDate`, optional `eventEndsAt`, `eventLocation`, `registrationUrl`), `createPost` creates the `Event` row and links `Post.linkedEventId` inside the same Prisma `$transaction`.
  - When publishing a `JOB` or `INTERNSHIP` post (providing `company`, optional `location`, `employmentType`, `applyUrl`, `expiresAt`), `createPost` creates the `Job` row (with `isInternship: category === 'INTERNSHIP'`) and links `Post.linkedJobId` transactionally.
- **Duplicate / retry idempotency:** Added `Post.clientMutationId` with composite unique constraint `@@unique([authorId, clientMutationId])` so repeated submissions return the existing synced post without duplicating `Event` or `Job` records.
- **Synchronized deletion:** `deletePost` cleans up any associated `linkedEventId` / `linkedJobId` records cleanly.
- **Jobs & Events Directory tabs & RSVP (`backend/src/controllers/public.controller.js`, `frontend/src/pages/DirectoryPage.jsx`):**
  - Added `?type=all|job|internship` filtering on `GET /api/public/jobs` and **All Opportunities**, **Jobs**, and **Internships** filter tabs on `/jobs`.
  - Added authenticated **Register / Registered** Event RSVP support and **Message** button on Alumni Directory cards.
- **Safe compatibility for older unlinked posts:** `GET /api/public/events` and `GET /api/public/jobs` return `communityNotices` containing older unlinked `EVENT` / `JOB` / `INTERNSHIP` posts rendered under a clearly labeled **Shared in Community Feed** section on `/events` and `/jobs` without fabricating missing structured dates or company names.

---

## 8. Private Messaging Architecture

- **Endpoints (`backend/src/routes/network.routes.js`, `backend/src/controllers/network.controller.js`):**
  - `GET /api/network/conversations`: Supports optional `?q=` search filtering across peer name/company/department and returns accepted student/alumni connections (including accepted connections with no messages yet) sorted by latest activity plus `unreadTotal`.
  - `GET /api/network/messages/unread-count`: Lightweight endpoint backing the navbar unread count badge in `PrimaryNavigation.jsx` (polled every `20s` when authenticated and refreshed on navigation).
  - `GET /api/network/conversations/:userId`: Supports `?before=<ISO timestamp>&limit=` cursor pagination returning `{ peer, messages, hasMore }` and marks unread incoming messages from that peer as read.
  - `POST /api/network/messages`: Creates validated text messages (`1`–`4000` chars) and triggers `NEW_MESSAGE` notifications.
- **Dedicated Messages UI (`frontend/src/pages/MessagesPage.jsx`):**
  - Desktop split view (searchable conversation list left, active thread + composer right) and responsive mobile list/thread switching.
  - Entry points via **Message** buttons on Alumni Directory cards (`DirectoryPage.jsx`), user profiles (`ProfilePage.jsx`), **Messages** quick link (`DashboardPage.jsx`), and top navbar icon with unread badge (`PrimaryNavigation.jsx`).
  - Uses visibility-aware polling (pauses when tab is hidden), auto-scrolls new outgoing messages, supports loading older message history (`hasMore`), and omits fake online indicators or read-receipt illusions.

---

## 9. Messaging Privacy and Authorization

- **Connection consent enforcement (`assertAcceptedConnection` in `backend/src/controllers/network.controller.js`):** Reading messages (`listMessages`) and sending messages (`sendMessage`) strictly require an `ACCEPTED` `Connection` row between the two participants. Navigating to `/messages?userId=<id>` before connection shows a consent prompt allowing the user to send a connection request or accept a pending request directly.
- **Account-status & role safeguards:** Both participants must have `accountStatus: 'ACTIVE'` and non-`ADMIN`/`STAFF` roles. Suspended (`DENIED`), soft-deleted (`DELETED`), unauthenticated, or third-party users attempting to guess conversation peer IDs receive `403`/`404` rejections. Administrators (`ADMIN`) cannot read or inject private member messages via networking endpoints.
- **Rate limits (`backend/src/routes/network.routes.js`):** Applied `messageLimiter` (`30` requests/min) to `POST /api/network/messages` and `connectLimiter` (`40` requests/15 min) to `POST /api/network/connections/:userId`.

---

## 10. Database Migrations

Additive Prisma migration added without altering prior migrations or resetting PostgreSQL:

- **Migration:** [`backend/prisma/migrations/20261220200000_phase3b_profile_opps_messaging/migration.sql`](../backend/prisma/migrations/20261220200000_phase3b_profile_opps_messaging/migration.sql)
- **Schema changes ([`backend/prisma/schema.prisma`](../backend/prisma/schema.prisma)):**
  - `User.profileImagePublicId String?`
  - `Post.clientMutationId String?`, `Post.linkedEventId String? @unique @db.Uuid`, `Post.linkedJobId String? @unique @db.Uuid`
  - Composite unique index `@@unique([authorId, clientMutationId])` on `Post`
  - Optional 1:1 foreign-key relations between `Post` and `Event` (`PostLinkedEvent`, `onDelete: SetNull`) / `Job` (`PostLinkedJob`, `onDelete: SetNull`).

---

## 11. Files Modified / Added (Phase 3B)

- **Database & Backend:**
  - `backend/prisma/schema.prisma`
  - `backend/prisma/migrations/20261220200000_phase3b_profile_opps_messaging/migration.sql`
  - `backend/src/middleware/imageUpload.js`
  - `backend/src/services/cloudinary.service.js`
  - `backend/src/controllers/profile.controller.js`, `backend/src/routes/profile.routes.js`
  - `backend/src/controllers/posts.controller.js`, `backend/src/routes/posts.routes.js`
  - `backend/src/controllers/opportunities.controller.js`
  - `backend/src/controllers/public.controller.js`
  - `backend/src/controllers/network.controller.js`, `backend/src/routes/network.routes.js`
  - `backend/src/controllers/admin.controller.js`
  - `backend/tests/phase3b.communityAndNetworking.test.js`
- **Member Frontend & Admin Portal:**
  - `frontend/src/index.css`, `frontend/src/styles/landing.css`, `frontend/src/styles/application.css`
  - `frontend/src/layouts/MainLayout.jsx`
  - `frontend/src/components/navigation/PrimaryNavigation.jsx`
  - `frontend/src/components/feed/PostCard.jsx`
  - `frontend/src/pages/DashboardPage.jsx`
  - `frontend/src/pages/ProfilePage.jsx`
  - `frontend/src/pages/DirectoryPage.jsx`
  - `frontend/src/pages/MessagesPage.jsx`
  - `frontend/src/pages/MentorshipPage.jsx`, `frontend/src/pages/NotificationsPage.jsx`, `frontend/src/pages/SavedPostsPage.jsx`
  - `admin/src/pages/MembersPage.jsx`

---

## 12. Automated Test Results

All checks executed cleanly after the final code edit (`frontend/src/styles/application.css`):

| Check | Command | Result |
| --- | --- | --- |
| Backend test suite | `npm --workspace backend test` | **20 / 20 passed**, `0` failed, `0` skipped (`26.5s`), including live PostgreSQL + Cloudinary tests in `phase3a.mediaPosts.test.js` and `phase3b.communityAndNetworking.test.js` |
| Prisma schema validation | `npm --workspace backend run db:validate` | Passed (`The schema at prisma\schema.prisma is valid`) |
| Frontend ESLint | `npm run lint` | Passed (`0` errors / warnings) |
| Admin ESLint | `npm run lint:admin` | Passed (`0` errors / warnings) |
| Frontend production build | `npm --workspace frontend run build` | Passed (`dist/assets/index-DvwZEZWZ.js` `442.43 kB`, `3.95s`) |
| Admin production build | `npm run build:admin` | Passed (`dist/assets/index-CagkKXuz.js` `388.93 kB`, `2.44s`) |
| Git whitespace / conflict check | `git diff --check` | Passed (exit code `0`) |

---

## 13. Live API Verification

Covered inside `backend/tests/phase3b.communityAndNetworking.test.js` and live local stack testing against `http://localhost:5000` + PostgreSQL + Cloudinary:

- Uploading, replacing, and deleting own profile picture on `POST /api/profiles/me/avatar` and `DELETE /api/profiles/me/avatar` with Cloudinary asset replacement cleanup and CSRF enforcement.
- Rejection of non-image buffers and unauthorized profile edits (`400` / `403`).
- Transactional creation of `EVENT`, `JOB`, and `INTERNSHIP` posts syncing to `/api/public/events` and `/api/public/jobs?type=job|internship`, idempotent retry via `clientMutationId`, synchronized post deletion removing linked records, and safe `communityNotices` exposure for older unlinked posts.
- Private messaging consent enforcement (`403` before connection acceptance, `403` for third-party conversation peeking, `403` for Admin access, `403` / session rejection for denied or deleted accounts), conversation search, cursor pagination, and `/api/network/messages/unread-count`.

---

## 14. Browser Verification

Verified live end-to-end in headless Microsoft Edge (CDP) against `http://localhost:5173`, `http://localhost:5175`, and `http://localhost:5000` using temporary synthetic users (`p3b-browser-*`), subsequently removed cleanly:

- **Responsive widths (`320`, `375`, `390`, `768`, `1024`, `1280`, `1440`, `1920`):** `scrollWidth <= innerWidth` and `headerOverlapOk: true` (sticky navbar clears `.dashboard-heading`) on all 8 viewports.
- **Reduced motion:** Emulated `prefers-reduced-motion: reduce`; verified `window.matchMedia('(prefers-reduced-motion: reduce)').matches === true` and `.page-enter` `animationDuration` collapses to `<= 0.001s` (`0.01ms`).
- **Profile picture UI:** Uploaded PNG avatar on `ProfilePage`, verified preview modal render, saved picture, verified `.nav-user__avatar img` navbar sync, verified Admin Portal (`/alumni`) table avatar visibility.
- **Compact feed & opportunity sync:** Verified `.composer-card` inline composer removal, opened **+ Create Post** modal as alumni, published `Cloud Architect Opening` (`JOB` for `CloudScale Labs`), verified immediate appearance in feed and `/jobs`, verified restricted student sees **Request posting access** rather than **+ Create Post**.
- **Messaging flow:** Verified `Message` button on Alumni Directory card opens consent prompt on `/messages?userId=...`, student sent consent request, alumni accepted directly in `MessagesPage` and replied, live message rendered and incremented student's navbar unread counter (`1`).
- **Runtime cleanliness:** `pageExceptions: []`, `consoleErrors: []`. Post-verification database check confirmed `0` residual `p3b-*` test users or allowlist rows and full preservation of existing records (`11` users, `3` existing posts, `1` existing connection).

---

## 15. Desktop and Mobile Screenshots (Synthetic Data)

Clean synthetic-data verification captures were inspected during session QA (stored outside the Git repository):

- Desktop (`1440px`) compact community feed, Create Post result, synced job card, and uploaded avatar (`phase3b-desktop-feed.png`).
- Mobile (`390px`) community feed and compact header (`phase3b-mobile-feed.png`).
- Desktop (`1440px`) two-pane Messages view with circular avatars and active thread (`phase3b-desktop-messages.png`).
- Mobile (`390px`) Messages single-pane active thread with back navigation (`phase3b-mobile-messages.png`).

---

## 16. Remaining Limitations

1. **Private messaging delivery uses polling (20s / active thread refresh):** No WebSocket/Redis pub-sub server was introduced in this phase to keep local resource overhead minimal; near-real-time chat updates rely on polling while the tab is visible.
2. **Legacy unlinked categorized posts:** Existing `Post` rows created before Phase 3B (`3` posts in local DB) with categories `JOB`, `INTERNSHIP`, or `EVENT` do not have `Event` / `Job` table rows and appear under the compatibility **Shared in Community Feed** section on `/events` and `/jobs` until re-posted with structured fields or manually curated.
3. **Production email OTP deferred:** Development registration bypass (`ALLOW_DEV_REGISTRATION_WITHOUT_OTP`) remains active only for non-production local testing until SMTP/email delivery is configured in the final deployment phase.
4. **Cloudinary post media URLs:** As documented in Phase 3A, post media delivery privacy remains constrained by the configured Cloudinary account delivery settings.

---

## 17. Manual Testing Instructions

1. Start all local services:
   ```powershell
   npm run dev:all
   ```
2. Sign in as an authorized alumni account at `http://localhost:5173/login`.
3. Open **My profile**, click the camera edit button on the avatar, select a JPG/PNG/WebP image (`<= 5 MB`), adjust zoom, and click **Save picture** -> confirm the new avatar updates in the top navigation bar and in the Admin Portal (`http://localhost:5175/alumni`).
4. Open **My community** (`/dashboard`), click **+ Create Post**, choose **Event**, **Job**, or **Internship**, fill structured fields, and publish -> verify the post appears in the feed with an interactive card and also lists automatically on `/events` or `/jobs` (under **All Opportunities**, **Jobs**, or **Internships**).
5. Sign in as an authorized student, open `/alumni`, click **Message** on an alumni card to send a connection consent request (if not already connected), accept on the alumni account, send messages back and forth, and verify unread message counts update cleanly across desktop and mobile (`390px`) layouts.

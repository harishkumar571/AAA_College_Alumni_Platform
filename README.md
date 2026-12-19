# College Alumni Platform

![React](https://img.shields.io/badge/React-19-149eca?logo=react&logoColor=white)
![Vite](https://img.shields.io/badge/Vite-8-646CFF?logo=vite&logoColor=white)
![Node.js](https://img.shields.io/badge/Node.js-22-339933?logo=nodedotjs&logoColor=white)
![Express](https://img.shields.io/badge/Express-5-000000?logo=express&logoColor=white)
![PostgreSQL](https://img.shields.io/badge/PostgreSQL-19-4169E1?logo=postgresql&logoColor=white)
![Prisma](https://img.shields.io/badge/Prisma-6.19.3-2D3748?logo=prisma&logoColor=white)
![Docker](https://img.shields.io/badge/Docker-Compose-2496ED?logo=docker&logoColor=white)

A private networking platform that helps students, alumni, and college staff stay connected, share opportunities, and participate in their college community. The project combines a React web application with an Express API, PostgreSQL persistence through Prisma, and optional Cloudinary image storage.

> **Project status:** This repository is an actively developed college project. The public pages and several authenticated platform flows are implemented. A few integrations and UI modules remain incomplete; they are called out below rather than represented as finished.

## Table of contents

- [Overview](#project-overview)
- [Features](#key-features)
- [Technology stack](#technology-stack)
- [Architecture](#system-architecture)
- [Folder structure](#project-folder-structure)
- [Prerequisites](#prerequisites)
- [Installation and setup](#installation-and-setup)
- [Docker](#docker-setup)
- [Environment variables](#environment-variables)
- [Database architecture](#database-architecture)
- [API reference](#api-documentation)
- [Using the application](#application-usage)
- [Screenshots](#screenshots)
- [Testing](#testing-and-verification)
- [Troubleshooting](#troubleshooting)
- [Security](#security-practices)
- [Known limitations and future work](#known-limitations-and-future-enhancements)
- [Contributing](#contributing)
- [License and author](#license-and-author)

## Project overview

The College Alumni Platform is intended to give a college community a trusted place to discover alumni, share news and career opportunities, ask for mentorship, and keep up with events. Students can build connections and request permission to publish; alumni and staff can contribute content according to platform rules; staff members can review alumni verification and moderation queues.

The application is designed for three community roles—**students**, **alumni**, and **college staff**. The database also defines an **ADMIN** role for privileged operations. Public registration does not allow a visitor to choose STAFF or ADMIN.

## Key features

The following list reflects routes, controllers, Prisma models, and screens present in this repository. A backend endpoint or data model does not necessarily mean a complete user-facing workflow exists yet.

### Public and account features

- Public landing page, About page, alumni directory, events directory, and jobs directory.
- Public platform statistics, alumni, events, and job data are fetched from the API.
- Student/alumni registration and login pages, password visibility controls, and a forgot-password information page.
- Student is the default registration role; alumni accounts start unverified. Staff and admin role assignment is not offered during public sign-up.
- JWT access/refresh sessions use HTTP-only cookies, refresh-session persistence, and CSRF-token checks on state-changing requests.
- Theme preference persists between visits; responsive navigation, reduced-motion-aware reveal effects, loading/empty states, and toast notifications are present.

### Authenticated platform features

- Community posts, comments, likes, saved posts, post reporting, and student posting-permission requests.
- Profile viewing and editing for implemented basic profile fields.
- Connection requests and responses, mentor discovery, mentorship requests, and direct messages.
- Notifications and read/unread updates.
- Event creation/registration and job/internship creation/closing APIs.
- Staff/admin API for metrics, user listings, moderation queue, and alumni verification.
- Authenticated image-upload endpoint backed by Cloudinary when valid credentials are configured.

### Role rules in the current backend

| Role | Current capabilities and constraints |
| --- | --- |
| Student | `canPublish` defaults to `false`; can request posting permission. Posting authorization is checked by the API. |
| Alumni | Can register as alumni, but `alumniVerified` defaults to `false`. Some publishing operations require an approved/verified role as enforced by backend controllers. |
| Staff | Can access staff-protected moderation and verification APIs. Staff accounts must be provisioned through a trusted process; they cannot self-register publicly. |
| Admin | Supported by role-based authorization and staff/admin routes. No public admin registration is available. |

## Technology stack

| Area | Technologies |
| --- | --- |
| Frontend | React 19, JavaScript, Vite 8, React Router, Tailwind CSS 4, Axios, Lucide React, React Hot Toast |
| Backend | Node.js 22 runtime, JavaScript ES modules, Express 5 |
| Data | PostgreSQL, Prisma ORM and Prisma Client 6.19.3 |
| Authentication and validation | JWT, bcrypt, HTTP-only cookies, CSRF token checks, Zod |
| Media | Cloudinary SDK, Multer, upload signature/type validation |
| Quality and development | ESLint, Node test runner, npm workspaces |
| Containerization | Docker multi-stage backend image and Docker Compose |

## System architecture

The browser loads the Vite-built React application and sends JSON API requests to Express. The backend validates requests, applies authentication/authorization rules, and uses Prisma to access PostgreSQL. Image uploads pass through the authenticated API and are sent to Cloudinary; the database stores media metadata and provider URLs.

```mermaid
flowchart LR
    Visitor[Student, alumni, or staff browser]
    Web[React + Vite frontend]
    API[Express API<br/>Node.js]
    Auth[JWT cookies + CSRF checks]
    ORM[Prisma Client 6]
    DB[(PostgreSQL)]
    Upload[Validated image upload]
    Cloud[Cloudinary]

    Visitor --> Web
    Web -->|HTTP JSON / cookies| API
    API --> Auth
    API --> ORM
    ORM --> DB
    API --> Upload
    Upload --> Cloud
    API -->|media URL and metadata| ORM
```

The checked-in Compose configuration runs **only the backend**. PostgreSQL is expected to be available on the host; on Docker Desktop for Windows, the container connects through `host.docker.internal`. Compose does not create another database server or automatically apply migrations.

## Project folder structure

```text
college-alumni-platform/
├── backend/
│   ├── prisma/
│   │   ├── migrations/          # Versioned PostgreSQL migrations
│   │   └── schema.prisma        # Models, enums, relations, indexes
│   ├── scripts/                 # Cloudinary checks and upload smoke check
│   ├── src/
│   │   ├── config/              # Environment, Prisma, Cloudinary config
│   │   ├── controllers/         # Request handlers
│   │   ├── middleware/          # Auth, CSRF, validation, errors, uploads
│   │   ├── routes/              # Express route modules
│   │   ├── services/            # Cloudinary/media operations
│   │   ├── utils/               # Tokens, password and upload helpers
│   │   ├── app.js               # Express middleware and route mounts
│   │   └── server.js            # Startup and graceful shutdown
│   ├── .env.example             # Safe local backend template
│   ├── Dockerfile
│   └── package.json
├── docs/
│   └── phase-2-architecture-review.md
├── frontend/
│   ├── src/
│   │   ├── components/          # Navigation, feed, reusable UI, boundary
│   │   ├── context/             # Authentication and theme providers
│   │   ├── hooks/               # Authentication, theme, reveal hooks
│   │   ├── layouts/             # Shared page layout
│   │   ├── pages/               # Public and authenticated screens
│   │   ├── routes/              # React Router route definitions
│   │   ├── services/            # Axios API and media clients
│   │   ├── styles/              # Landing, app, and component styles
│   │   ├── App.jsx
│   │   └── main.jsx
│   ├── .env.example             # Safe frontend template
│   ├── index.html
│   └── package.json
├── .dockerignore
├── .env.example                 # Safe Docker Compose environment template
├── .gitignore
├── docker-compose.yml           # Backend only; uses host PostgreSQL
├── package.json                 # npm workspace commands
└── package-lock.json
```

Local `.env` files and `backend/.env.docker` are intentionally not listed as tracked configuration files; create them from the safe templates. The repository currently has no root `LICENSE` file or author metadata.

## Prerequisites

- Git, for cloning and version control.
- Node.js **22 LTS** and npm. Vite 8 and the backend Docker image target modern Node; use Node 22 for a consistent setup.
- PostgreSQL reachable from the backend. The development environment represented in the templates uses `localhost:5433`; PostgreSQL's default port is often `5432`, so adjust the URL if your server differs.
- Docker Desktop with Docker Compose v2, only if using the containerized backend.
- A Cloudinary account only if image upload is needed. The app can start without Cloudinary credentials, but media upload will not be available.
- A trusted way to provision staff/admin accounts. Public registration intentionally does not create them.

## Installation and setup

### 1. Clone and install

Replace `<repository-url>` with the GitHub clone URL for your copy of the project.

```powershell
git clone <repository-url> college-alumni-platform
cd college-alumni-platform
npm install
```

macOS/Linux:

```bash
git clone <repository-url> college-alumni-platform
cd college-alumni-platform
npm install
```

The root package declares npm workspaces for `frontend` and `backend`, so install dependencies once from the project root.

### 2. Create environment files

Windows PowerShell:

```powershell
Copy-Item backend/.env.example backend/.env
Copy-Item frontend/.env.example frontend/.env
```

macOS/Linux:

```bash
cp backend/.env.example backend/.env
cp frontend/.env.example frontend/.env
```

Edit `backend/.env` locally. Set `DATABASE_URL` to your PostgreSQL host, port, database, username, and password. URL-encode special characters in a password (for example, `@` becomes `%40`). Replace both JWT placeholders with different random secrets of at least 32 characters. Do not paste real credentials into this README, source files, or commits.

Generate suitable secrets (run twice, using a new value each time):

```powershell
node -e "console.log(require('node:crypto').randomBytes(48).toString('base64url'))"
```

```bash
node -e "console.log(require('node:crypto').randomBytes(48).toString('base64url'))"
```

The backend config requires `DATABASE_URL`, `JWT_SECRET`, and `JWT_REFRESH_SECRET`. It validates that both JWT secrets are at least 32 characters. Cloudinary variables must either all be filled or all be left blank.

### 3. Create the PostgreSQL database

Create a database and application role in PostgreSQL using an administrator account. The SQL below is for a **new local development database**; choose a strong password and replace the placeholder before executing it. Do not rerun `CREATE ROLE` or `CREATE DATABASE` if they already exist.

```sql
CREATE ROLE alumni_admin LOGIN PASSWORD 'replace-with-a-strong-local-password';
CREATE DATABASE college_alumni_db OWNER alumni_admin;
```

Connect to `college_alumni_db` as an administrator and grant the app role access to the schema:

```sql
GRANT ALL ON SCHEMA public TO alumni_admin;
ALTER SCHEMA public OWNER TO alumni_admin;
```

Use the same username/password and actual port in `backend/.env`. For an existing shared database, have its administrator review role and schema ownership instead of applying broad ownership changes blindly. `prisma migrate dev` uses a shadow database and may require the development role to have `CREATEDB`; production-style `migrate deploy` does not require shadow database creation.

### 4. Generate Prisma Client and apply migrations

From the project root:

```powershell
npm run db:generate
npm run db:deploy
```

These commands generate Prisma Client and apply the repository's committed migrations to the configured database. The migrations currently present are:

1. `20261219072420_init`
2. `20261219104759_platform_foundation`
3. `20261219110815_platform_features`

For local schema development only, create a new migration with:

```powershell
npm --workspace backend run db:dev -- --name describe_your_change
```

Commit the generated migration. Never use `prisma migrate reset` against a database with data. Do not use `db push` in place of the checked-in migration history.

### 5. Configure Cloudinary (optional)

In the Cloudinary dashboard, obtain the cloud name, API key, and API secret. Put all three in `backend/.env`; never use the API secret in frontend variables. Check the provider connection with:

```powershell
npm --workspace backend run cloudinary:check
```

An optional upload smoke check attempts to upload a tiny test image and remove it afterwards:

```powershell
npm --workspace backend run cloudinary:upload-smoke
```

See [Known limitations](#known-limitations-and-future-enhancements) before relying on uploads: a previous upload smoke check received HTTP 403 even though connectivity was configured.

### 6. Start backend and frontend

Start both in one terminal:

```powershell
npm run dev
```

Or use separate terminals from the project root:

```powershell
npm run dev:backend
```

```powershell
npm run dev:frontend
```

The API defaults to `http://localhost:5000`; Vite defaults to `http://localhost:5173`. Open **http://localhost:5173** in a browser. The backend's database-aware health endpoint is **http://localhost:5000/api/health**.

## Docker setup

Compose runs the backend container and connects it to PostgreSQL already running on the host. It does not include a PostgreSQL service, named database volume, or automatic migration step.

Create the Docker environment file using the root template:

```powershell
Copy-Item .env.example backend/.env.docker
```

Edit `backend/.env.docker` and provide the actual database password and two secure JWT secrets. The database hostname in the Docker URL must be `host.docker.internal`, not `localhost`. The template uses host port `5433`; change it to your PostgreSQL listening port if needed. Ensure PostgreSQL accepts connections from Docker Desktop and the Windows firewall permits them.

Build and start:

```powershell
docker compose build backend
docker compose up -d backend
```

Inspect status and backend logs, then call the health endpoint:

```powershell
docker compose ps
docker compose logs --tail=50 backend
Invoke-RestMethod http://localhost:5000/api/health
```

Other lifecycle commands:

```powershell
docker compose stop backend
docker compose restart backend
docker compose build --no-cache backend
docker compose down
```

`docker compose down` stops/removes the backend container and its network; it does not stop, remove, or reset the host PostgreSQL database. Compose currently publishes `${BACKEND_PORT:-5000}` and sets the container's internal port to `5000`. It always builds the `runtime` target and sets `NODE_ENV=production`; `BACKEND_TARGET` in the root template is presently unused.

## Environment variables

Templates are provided in the root, `backend/`, and `frontend/`. Values below are safe examples only; replace placeholders in ignored local environment files.

| Variable | Used by | Required | Purpose / safe example |
| --- | --- | --- | --- |
| `DATABASE_URL` | Backend / Prisma; Compose | Yes | PostgreSQL connection URL. Local example: `postgresql://alumni_admin:YOUR_PASSWORD@localhost:5433/college_alumni_db?schema=public`; Docker uses `host.docker.internal` instead of `localhost`. |
| `PORT` | Backend | No | Express port; defaults to `5000`. Compose sets internal port `5000`. |
| `BACKEND_PORT` | Compose | No | Host port mapped to backend; defaults to `5000`. Set in the shell or Compose interpolation environment if changing it. |
| `NODE_ENV` | Backend / Compose | No | `development`, `test`, or `production`; backend defaults to `development`, Compose sets `production`. |
| `FRONTEND_URL` | Backend | No | Exact allowed CORS origin; default/template value `http://localhost:5173`. |
| `JWT_SECRET` | Backend | Yes | At least 32 characters; generate a unique random secret. |
| `JWT_REFRESH_SECRET` | Backend | Yes | A different random secret of at least 32 characters. |
| `JWT_EXPIRES_IN` | Backend | No | Access-token lifetime string; template uses `1h`. |
| `CLOUDINARY_CLOUD_NAME` | Backend | Optional | Cloudinary cloud name. Configure together with both other Cloudinary variables. |
| `CLOUDINARY_API_KEY` | Backend | Optional | Cloudinary API key; backend only. |
| `CLOUDINARY_API_SECRET` | Backend | Optional | Cloudinary API secret; backend only and never commit. |
| `VITE_API_URL` | Frontend | No | API base URL; template uses `http://localhost:5000/api`. Vite variables are public in the browser bundle; never put secrets here. |
| `BACKEND_TARGET` | Root template | Not currently consumed | Exists in `.env.example`; Compose explicitly selects the Dockerfile `runtime` target. |

The `.gitignore` excludes `.env`, `.env.*`, nested equivalents, Docker environment files, `node_modules`, generated build output, logs, and local uploads, while allowing `.env.example` templates. The checked-in templates contain placeholder credentials only. Confirm ignored status before committing new secret filenames.

## Database architecture

Prisma is configured for PostgreSQL in `backend/prisma/schema.prisma`. UUIDs are used for model identifiers. Timestamp fields track creation/update and state changes; relations use explicit foreign keys, indexes, uniqueness constraints, and defined deletion behavior.

| Model | Purpose and important relationships |
| --- | --- |
| `User` | Account, role, posting permission, alumni verification, and basic profile details. Parent for authored content, sessions, connections, event/job listings, and messaging. Email is unique. |
| `Post` | User-authored post with category, moderation state, comments, likes, saved relations, media, and reports. |
| `Comment` | Belongs to a post and author; deleted with either parent. |
| `Like` | Join between user and post; unique `(postId, userId)` prevents duplicate likes. |
| `SavedPost` | Join between user and post; unique `(postId, userId)` prevents duplicate saves. |
| `PermissionRequest` | Student request with status and optional reviewer/review note. Reviewer is set null if removed; requesting student deletion cascades. |
| `Media` | Owner, type, provider URL/public ID and optional post. Post deletion sets the optional `postId` to null. |
| `Notification` | Recipient, optional actor, type, message, and read timestamp. |
| `Connection` | Directed sender/recipient connection request and status; unique per direction. |
| `Event` | User-created event and status/date indexes; has registrations. |
| `EventRegistration` | Event/user join; unique `(eventId, userId)`. |
| `Job` | User-created job or internship listing, status, employer, and application details. |
| `MentorshipRequest` | Mentee/mentor relationship and request status; unique per mentee/mentor pair. |
| `Message` | Sender/recipient message and read timestamp; indexed for conversation queries. |
| `Report` | Report author, optional post/reviewer, reason, and moderation status. |
| `AuthSession` | User-bound refresh-session token hash, expiry, and revocation state. |

Enums in the current schema include `UserRole`, `ConnectionStatus`, `ListingStatus`, `MentorshipStatus`, `ReportStatus`, `PostCategory`, `PermissionStatus`, `MediaType`, and `NotificationType`. Student publishing permission and alumni verification default to false. The committed migration history is the source of truth for database changes.

## API documentation

Base URL: `http://localhost:5000/api`. JSON endpoints are mounted by `backend/src/app.js`. Endpoints marked **Authenticated** require a valid session cookie or accepted bearer token. Mutating endpoints generally require the CSRF cookie/header pair (`x-csrf-token`) in addition to authentication. Validation errors use the API's centralized handling.

| Method | Endpoint | Description | Access |
| --- | --- | --- | --- |
| GET | `/health` | Checks API and executes a real `SELECT 1` against PostgreSQL. | Public |
| GET | `/health/cloudinary` | Checks provider connectivity when Cloudinary is configured. | Public |
| GET | `/auth/csrf` | Issues/returns CSRF token cookie for subsequent requests. | Public |
| POST | `/auth/register` | Register a student or unverified alumni account. | Public + CSRF + rate limit |
| POST | `/auth/login` | Start a session. | Public + CSRF + rate limit |
| POST | `/auth/refresh` | Rotate/refresh a session. | Session cookie + CSRF |
| POST | `/auth/logout` | Revoke/logout session. | CSRF |
| GET | `/auth/me` | Return the current account. | Authenticated |
| GET | `/public/stats` | Public platform counts. | Public |
| GET | `/public/alumni` | Public alumni directory data. | Public |
| GET | `/public/events` | Published event data. | Public |
| GET | `/public/jobs` | Published jobs and internships. | Public |
| GET, POST | `/posts` | List feed and create a post. | Authenticated; POST also CSRF and publishing permission |
| GET | `/posts/saved` | List the current user's saved posts. | Authenticated |
| POST | `/posts/permissions` | Request student posting permission. | Authenticated + CSRF |
| PATCH | `/posts/permissions/:requestId/review` | Review/revoke a posting request. | Staff/Admin + CSRF |
| PATCH | `/posts/reports/:reportId/review` | Review a reported post. | Staff/Admin + CSRF |
| GET, POST | `/posts/:postId/comments` | Read or add post comments. | Authenticated; POST + CSRF |
| POST | `/posts/:postId/likes` | Toggle a post like. | Authenticated + CSRF |
| POST | `/posts/:postId/save` | Toggle a saved post. | Authenticated + CSRF |
| POST | `/posts/:postId/reports` | Report a post. | Authenticated + CSRF |
| DELETE | `/posts/:postId` | Delete a post subject to authorization. | Authenticated + CSRF |
| GET | `/profiles/:userId` | Read a profile. | Authenticated |
| PATCH | `/profiles/me` | Update the current user's supported profile fields. | Authenticated + CSRF |
| POST | `/events` | Create an event. | Authenticated + CSRF + role rules |
| POST | `/events/:eventId/registrations` | Register for an event. | Authenticated + CSRF |
| POST | `/jobs` | Create a job/internship listing. | Authenticated + CSRF + role rules |
| PATCH | `/jobs/:jobId/close` | Close a listing subject to ownership/role rules. | Authenticated + CSRF |
| GET | `/network/connections` | List the current user's connections. | Authenticated |
| POST | `/network/connections/:userId` | Request a connection. | Authenticated + CSRF |
| PATCH | `/network/connections/:requestId/respond` | Accept/reject a connection request. | Authenticated + CSRF |
| GET | `/network/mentors` | Discover mentor profiles. | Authenticated |
| GET | `/network/mentorships` | List the current user's mentorship requests. | Authenticated |
| POST | `/network/mentorships/:userId` | Request mentorship from a user. | Authenticated + CSRF |
| PATCH | `/network/mentorships/:requestId/respond` | Respond to a mentorship request. | Authenticated + CSRF |
| GET | `/network/conversations` | List conversations. | Authenticated |
| GET | `/network/conversations/:userId` | Read messages with a user. | Authenticated |
| POST | `/network/messages` | Send a message. | Authenticated + CSRF |
| GET | `/notifications` | List current user's notifications. | Authenticated |
| PATCH | `/notifications/read-all` | Mark all notifications as read. | Authenticated + CSRF |
| PATCH | `/notifications/:notificationId/read` | Mark one notification as read. | Authenticated + CSRF |
| POST | `/media/images` | Upload an image to Cloudinary; multipart form field is `image`. | Authenticated + configured Cloudinary |
| GET | `/admin/metrics` | Platform metrics. | Staff/Admin |
| GET | `/admin/users` | User listing. | Staff/Admin |
| GET | `/admin/moderation/queue` | Moderation work queue. | Staff/Admin |
| PATCH | `/admin/alumni/:userId/verification` | Verify/unverify alumni. | Staff/Admin + CSRF |

For cookie-based browser requests, the frontend API service uses credentials. First obtain the CSRF token (`GET /auth/csrf`) and send the returned token in `x-csrf-token` on protected mutations. The health check can be tested without a session:

```powershell
Invoke-RestMethod http://localhost:5000/api/health
```

## Application usage

1. Visit the public landing page and browse About, Alumni, Events, or Jobs.
2. Register as a student or alumni, then log in. Alumni accounts remain unverified until staff approval.
3. Authenticated users can use the feed, profile, connections, mentorship, messaging, notifications, and saved-post pages where their account is authorized.
4. Students begin without publishing rights and can request permission; staff/admin review routes process requests and reports.
5. Staff/admin accounts are provisioned separately and can use administrative APIs and implemented moderation/verification screens.

The account pages and backend role checks do not replace institutional identity verification. Avoid using real student personal information until the deployment's privacy and operational requirements are reviewed.

## Screenshots

Screenshots are not currently committed. Add reviewed, non-sensitive captures under `docs/screenshots/` and replace the placeholders below when available.

| Screen | Capture |
| --- | --- |
| Landing page | _Screenshot pending — `docs/screenshots/landing.png`_ |
| Login and registration | _Screenshot pending — `docs/screenshots/auth.png`_ |
| Authenticated feed | _Screenshot pending — `docs/screenshots/feed.png`_ |
| Alumni directory | _Screenshot pending — `docs/screenshots/alumni-directory.png`_ |

## Testing and verification

Run from the project root unless a command explicitly changes directory:

```powershell
# Frontend static checks and production bundle
npm run lint
npm run build

# Backend unit tests
npm --workspace backend test

# Prisma schema and client
npm --workspace backend run db:validate
npm run db:generate

# Check migration state for the configured DATABASE_URL
Push-Location backend
npx prisma migrate status
Pop-Location

# API/database health after starting backend
Invoke-RestMethod http://localhost:5000/api/health

# Docker status, logs, and health endpoint (if using Compose)
docker compose ps
docker compose logs --tail=50 backend
Invoke-RestMethod http://localhost:5000/api/health
```

`migrate status` and the API health check require a reachable database and valid backend environment. `db:deploy` applies pending committed migrations; it is not a destructive reset. Cloudinary checks require configured credentials, and the upload smoke check performs a temporary provider upload followed by a deletion attempt.

## Troubleshooting

### Prisma cannot connect or reports permission denied for `public`

- Confirm `DATABASE_URL` names the intended host, port, database, and user. The local template uses port `5433`; Docker uses `host.docker.internal:5433`.
- Connect to the intended database and inspect `SELECT current_database(), current_user;` and the effective `public` schema privileges.
- Ensure the migration account can create tables and `_prisma_migrations` in `public`. A development migration (`migrate dev`) also creates a shadow database and may need `CREATEDB`; `migrate deploy` does not use a shadow database.
- Apply only administrator-approved grants to the intended database/schema. Do not reset the database to solve permissions.

### Docker cannot reach PostgreSQL

- Check the container's `DATABASE_URL` uses `host.docker.internal`, not container-local `localhost`.
- Confirm the host PostgreSQL server listens on the configured port and accepts Docker Desktop connections; review PostgreSQL `listen_addresses`, `pg_hba.conf`, and Windows Firewall if needed.
- Check `docker compose logs --tail=50 backend` and `docker compose ps`. The health check validates both the API process and database connectivity.
- Compose has no PostgreSQL service; `docker compose down` does not manage the locally installed database.

### Cloudinary returns HTTP 403

- Verify cloud name, API key, and API secret come from the same Cloudinary account/environment, are active, and are set together in backend environment only.
- Check Cloudinary account upload restrictions, allowed upload mode, usage limits, and provider logs. The health ping only confirms the API can reach Cloudinary; it does not guarantee upload authorization.
- The project previously received HTTP 403 from an actual upload smoke test. Uploads should be considered blocked until `npm --workspace backend run cloudinary:upload-smoke` succeeds with authorized credentials.

### CORS or browser requests fail

- `FRONTEND_URL` must exactly match the browser origin, usually `http://localhost:5173`.
- Keep Axios credential support enabled for cookie-based sessions and use the CSRF token flow for mutations.
- If Vite selects a different port because 5173 is occupied, update `FRONTEND_URL` to that exact port and restart the backend.

### Port is already in use

- Find and stop the process using port 5173 or 5000, or change Vite/backend host configuration and align `VITE_API_URL`, `FRONTEND_URL`, and `BACKEND_PORT` accordingly.
- For Docker, `BACKEND_PORT=5001` can map host port 5001 to container port 5000; update `VITE_API_URL` if the frontend must use that mapping.

### Vite shows a blank page

- Inspect the Vite terminal and browser developer console for the first module/import/runtime error.
- Confirm `npm install` completed from the workspace root, then run `npm run lint` and `npm run build`.
- Check that `frontend/.env` has a valid `VITE_API_URL`. Public landing sections are designed to render without successful API calls; a backend failure should affect dynamic data rather than require database access to display the public shell.
- Restart Vite after changing `.env` values and hard-refresh the browser.

### Backend does not start

- Check that `backend/.env` exists and has valid required values; never print secrets when sharing logs.
- Validate configuration and database access with `npm --workspace backend run db:validate` and `Invoke-RestMethod http://localhost:5000/api/health` after startup.
- For Docker, ensure `backend/.env.docker` exists; it is intentionally ignored and is not included in a fresh clone.

## Security practices

- `.env`, `.env.*` (including `.env.docker`), nested environment files, credentials, logs, uploads, and `node_modules` are excluded by `.gitignore`; only `.env.example` templates are allowed through. Verify a secret is ignored before staging it.
- Keep JWT and Cloudinary secrets on the backend. `VITE_*` variables are public and compiled into browser assets.
- Use separate, randomly generated access and refresh JWT secrets of at least 32 characters. Do not reuse production credentials for development.
- Passwords are hashed using bcrypt. Session tokens are stored as hashes in `AuthSession`; access/refresh cookies are HTTP-only, and state-changing routes check CSRF tokens.
- Express applies Helmet, configured credentialed CORS, input validation, and authentication/role middleware. Image handling applies upload validation and limits before Cloudinary storage.
- Public registration is limited to student/alumni roles; alumni verification and staff/admin provisioning require trusted workflows.
- Before production use, deploy behind HTTPS, review cookie/security settings for the production origin, add operational monitoring/backups, and test account recovery and abuse controls.

## Known limitations and future enhancements

These are current gaps or next steps, not completed features:

- **Cloudinary upload authorization:** a prior upload smoke test returned HTTP 403. Connectivity/ping is not proof that uploads are authorized; verify account settings and rerun the smoke check.
- **Password recovery:** the current forgot-password page is informational; no email delivery or reset-token workflow is configured.
- **Messaging:** message persistence and conversation APIs exist, but there is no WebSocket implementation; the current UI refreshes/polls rather than receiving real-time push.
- **Frontend coverage:** backend APIs/models exist for parts of event/job publishing, permissions, moderation, connections, mentorship, messaging, and administration, while corresponding full management workflows are not all exposed in the UI.
- **Profile depth:** the schema currently covers basic profile fields; structured education history, employment history, skills, achievements, and granular contact privacy are not modeled as separate records.
- **Operations:** Compose intentionally uses an existing host PostgreSQL instance; a self-contained production deployment, database backup/restore procedure, and CI pipeline are not included here.
- **Screenshots and legal metadata:** screenshots, an author attribution, and a license have not been supplied in the repository.

Potential future work includes verified institutional onboarding, email-based password recovery, reliable real-time messaging, expanded profile records, complete event/job/admin UI flows, richer pagination/search, deployment automation, and a documented backup strategy.

## Contributing

Contributions should preserve the existing migration history and keep secrets out of commits.

1. Fork the repository and clone your fork.
2. Create a focused branch: `git switch -c feature/short-description`.
3. Install from the workspace root and configure local ignored environment files.
4. Make the change and add/update tests where appropriate. For schema changes, create and commit a new Prisma migration; do not edit or remove migrations already applied elsewhere.
5. Run `npm run lint`, `npm run build`, and `npm --workspace backend test`; run Prisma validation for schema changes.
6. Review `git status` and the staged diff. Confirm no `.env`, credentials, local uploads, or generated build files are staged.
7. Commit with a clear message and open a pull request describing the change and verification performed.

## License and author

No `LICENSE` file or author attribution is present in the inspected repository. Add the appropriate license and author details before redistributing or presenting those details as repository facts.

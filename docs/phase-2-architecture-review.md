# Phase 2 architecture review

## Current structure

- `frontend/src/components`: shared interface components and navigation.
- `frontend/src/pages`: route-level screens.
- `frontend/src/layouts`: shared page chrome.
- `frontend/src/routes`: router declarations.
- `frontend/src/services`: API client and feature API modules.
- `backend/src/config`: validated environment, Prisma, and Cloudinary clients.
- `backend/src/controllers`: HTTP request handlers.
- `backend/src/middleware`: authentication, validation, uploads, and errors.
- `backend/src/routes`: API route modules.
- `backend/src/services`: database and Cloudinary operations.
- `backend/src/utils`: application errors and file signature checks.

## Existing Prisma model coverage

The current applied migration contains `User`, `Post`, `Comment`, `Like`, `SavedPost`, `PermissionRequest`, `Media`, and `Notification`, plus the corresponding role, category, permission, media, and notification enums. The existing model covers student publishing permission, author relationships, media ownership, interaction uniqueness, and notification recipients.

## Follow-up schema gaps

- `PostCategory` does not include `WORKSHOP`, although workshops are part of the product requirements.
- User profiles do not yet store cohort, graduation year, department, or biography fields.
- Jobs, internships, events, webinars, and workshops currently share generic post title/body fields; category-specific structured details are not modeled.
- Moderation is represented by a boolean and timestamp only; there is no moderation actor, reason, or hidden/deleted state.

These are recorded for product/schema planning. Phase 2 leaves the applied schema and migration history unchanged.

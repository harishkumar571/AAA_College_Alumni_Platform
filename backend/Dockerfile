# Build dependencies and generate the Prisma Client for the container's Linux runtime.
FROM node:22-bookworm-slim AS build
WORKDIR /app

COPY package.json package-lock.json ./
COPY backend/package.json backend/package.json
COPY frontend/package.json frontend/package.json
COPY backend/prisma ./backend/prisma

RUN npm ci --workspace backend --include-workspace-root=false
RUN apt-get update \
  && apt-get install -y --no-install-recommends openssl \
  && rm -rf /var/lib/apt/lists/*
RUN npm run db:generate --workspace backend
COPY backend/src ./backend/src

# Install a production-only dependency tree while retaining the generated client.
FROM node:22-bookworm-slim AS production-dependencies
WORKDIR /app

COPY package.json package-lock.json ./
COPY backend/package.json backend/package.json
COPY frontend/package.json frontend/package.json
RUN npm ci --workspace backend --include-workspace-root=false --omit=dev
COPY --from=build /app/node_modules/.prisma ./node_modules/.prisma

FROM node:22-bookworm-slim AS runtime
ENV NODE_ENV=production
ENV PORT=5000
WORKDIR /app

RUN apt-get update \
  && apt-get install -y --no-install-recommends ca-certificates openssl \
  && rm -rf /var/lib/apt/lists/*

COPY --from=production-dependencies --chown=node:node /app/node_modules ./node_modules
COPY --from=build --chown=node:node /app/backend/package.json ./backend/package.json
COPY --from=build --chown=node:node /app/backend/prisma ./backend/prisma
COPY --from=build --chown=node:node /app/backend/src ./backend/src

WORKDIR /app/backend
USER node
EXPOSE 5000
CMD ["npm", "start"]

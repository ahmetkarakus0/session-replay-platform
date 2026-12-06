# syntax=docker/dockerfile:1
# Single multi-target Dockerfile for the whole monorepo.
# Targets: sdk-build, api, migrate, web, demo (see docker-compose.yml).
# Directory layout is kept identical to the repo because packages link to
# ../../packages/shared (yarn `link:` / npm `file:`).

ARG NODE_VERSION=24
FROM node:${NODE_VERSION}-slim AS base
WORKDIR /app

# ---------- SDK build (produces packages/sdk/dist/sdk.js) ----------
FROM base AS sdk-build
COPY packages/shared ./packages/shared
COPY packages/sdk/package.json packages/sdk/yarn.lock ./packages/sdk/
RUN cd packages/sdk && yarn install --frozen-lockfile
COPY packages/sdk ./packages/sdk
RUN cd packages/sdk && yarn build

# ---------- API ----------
FROM base AS api
ENV NODE_ENV=development \
    PORT=4000 \
    SDK_DIST_PATH=/app/packages/sdk/dist/sdk.js
COPY packages/shared ./packages/shared
COPY apps/api/package.json apps/api/yarn.lock ./apps/api/
RUN cd apps/api && yarn install --frozen-lockfile
COPY apps/api ./apps/api
COPY --from=sdk-build /app/packages/sdk/dist ./packages/sdk/dist
WORKDIR /app/apps/api
EXPOSE 4000
# tsx is required: shared ships TypeScript source only.
CMD ["node_modules/.bin/tsx", "src/index.ts"]

# ---------- Migrations + seed (one-shot job) ----------
FROM base AS migrate
COPY db/package.json db/yarn.lock ./db/
RUN cd db && yarn install --frozen-lockfile
COPY db ./db
WORKDIR /app/db
CMD ["sh", "-c", "yarn migrate:up && yarn seed"]

# ---------- Web (Next.js) ----------
FROM base AS web
ENV NEXT_TELEMETRY_DISABLED=1
COPY packages/shared ./packages/shared
# shared's own deps (@rrweb/types) are needed to type-check the web build.
RUN cd packages/shared && yarn install --frozen-lockfile
COPY apps/web/package.json apps/web/package-lock.json ./apps/web/
RUN cd apps/web && npm ci
COPY apps/web ./apps/web
RUN cd apps/web && npm run build
WORKDIR /app/apps/web
ENV NODE_ENV=production \
    PORT=3000 \
    HOSTNAME=0.0.0.0
EXPOSE 3000
CMD ["npm", "run", "start"]

# ---------- SDK demo page (static, node built-ins only) ----------
FROM base AS demo
ENV PORT=8080
COPY packages/sdk/demo ./packages/sdk/demo
COPY --from=sdk-build /app/packages/sdk/dist ./packages/sdk/dist
WORKDIR /app/packages/sdk
EXPOSE 8080
CMD ["node", "demo/serve.mjs"]

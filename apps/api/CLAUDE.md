# apps/api

Node.js (Fastify) service.

## Responsibilities
- `POST /ingest`: `public_key` + origin validation, IP/key rate limits, session quotas, payload size limit; chunk and error writes. Production rejects `pk_dev_` keys.
- Auth: `/auth/register|login|logout|me` (argon2id via `@node-rs/argon2`, httpOnly `er_session` cookie; DB stores sha256 of token)
- Project CRUD (`/projects`, ownership via `owner_id`)
- Dashboard: `GET /projects/:projectId/errors[/:groupId]`, `GET /sessions/:id/events` (cookie `requireUser` + ownership; gunzip output capped ~64 MB)
- `GET /sdk.js` serves built SDK from `SDK_DIST_PATH`
- Error fingerprint: `sha256(kind + normalizeMessage + firstFrame(stack))` (server-side only)
- `yarn scan:masking <sessionId|latest> <canary…>` scans stored chunks for privacy canaries

## Setup
- Stack: Fastify 5, TypeScript, ESM (`"type": "module"`), yarn (`yarn.lock`), entry `src/index.ts`.
- Env: copy `.env.example` → `.env` (`DATABASE_URL`, `PORT` default **4000**, optional `WEB_ORIGIN`, `SDK_DIST_PATH`, `TRUST_PROXY`, `INGEST_RATE_PER_*`, `MAX_*_PER_SESSION`).
- Scripts: `type-check` (`tsc --noEmit`), `dev` (`tsx watch --env-file=.env src/index.ts`), `test` (`tsx --test src/**/*.test.ts`), `scan:masking`.
- tsconfig: `module: nodenext`, `strict`, `noUncheckedIndexedAccess`, `exactOptionalPropertyTypes`, `verbatimModuleSyntax`, `types: ["node"]`, `rootDir: src`, `outDir: dist` (`scripts/` excluded).

## Conventions
- Source lives in `src/`. With `nodenext`, relative imports use the `.js` extension (resolves to `.ts` source).
- Use `import type` for type-only imports (`verbatimModuleSyntax`).
- Shared types come from `packages/shared`, not redefined here.
- App factory: `buildApp({ pool, webOrigin?, cookieSecure?, sdkDistPath?, rejectDevKeys?, trustProxy?, ingestRate*, maxChunks*, maxBytes*, maxGunzipBytes? })` in `index.ts` (tests use Fastify `inject`); `main()` only when run as entry.
- Zod schemas live here typed against shared (`z.ZodType<…>` / casts under `exactOptionalPropertyTypes`); no zod in shared.

## Decisions / Pitfalls
- Native TS execution (`node src/index.ts`) does not load shared runtime constants via symlink; use `tsx`.
- `@errorreplay/shared` is a source-only yarn `link:` dependency (`../../packages/shared`) so edits stay live (yarn `file:` would copy).
- Ingest body is `Content-Type: text/plain` (JSON string); custom parser + `bodyLimit = LIMITS.MAX_BODY_BYTES` → `413 payload_too_large` (CORS echoed when Origin present).
- Cookie: `er_session`, httpOnly, SameSite=Lax, Path=/, Max-Age 7d (fixed, not sliding), Secure only in production. Token = 32 random bytes base64url; DB = sha256 hex.
- CSRF: mutations require `application/json`; if `Origin` is present it must equal `WEB_ORIGIN` (server-side fetch without Origin still passes).
- Rate limit + login throttle are **in-process** (`FixedWindowLimiter` / `FailureCounter` with sweep); not shared across instances. IP limit runs in `onRequest` (may lack CORS); key limit after origin passes (has CORS).
- `TRUST_PROXY` default false — wrong hop count enables IP spoofing.
- Project lookup cached 30s in-process; `PATCH /projects/:id` invalidates. Origin changes take ≤30s on other instances / until TTL.
- Foreign/missing project or session → **404** (no existence leak). Invalid uuid → 400.
- `pg` returns `bigint`/`bigserial` as strings — convert `errors.id` / `offset_ms` / counts with `Number(...)` before sending DTOs.
- Error handler: Fastify 4xx (`statusCode`) → that status + `{ ok:false, code:"bad_request" }` (not 500); 5xx logged without leaking bodies.

## Feature log
- 2026-12-06 — Docker image (`Dockerfile` target `api`): runs `tsx src/index.ts` (shared is source-only), copies the SDK bundle built in the `sdk-build` stage to `/app/packages/sdk/dist` and sets `SDK_DIST_PATH`; Compose healthcheck hits `GET /`.
  - Why: single-command stack; layout mirrors the repo so the `link:../../packages/shared` dependency resolves.
  - Watch out: Compose sets `NODE_ENV=development` (override `API_NODE_ENV`) because production rejects the seeded `pk_dev_` key; `WEB_ORIGIN` must equal the browser-facing dashboard origin or CSRF Origin checks fail.
- 2026-12-06 — Ingest hardening: IP/key rate limits, session chunk/byte quotas (`quota_exceeded`), epoch-ms integrity checks, 30s project cache, `trustProxy`, fixed 4xx error handler, gunzip output cap on session events.
  - Why: close abuse paths (flood, oversized sessions, proxy IP, 415→500) without Redis for MVP.
  - Watch out: clear `projectCache` in tests; quota pre-check skips existing seq retries; IP 429 may lack CORS (SDK already retries).
- 2026-12-06 — Cookie auth + project ownership: `/auth/*`, `requireUser`, `/projects` CRUD, project-scoped errors, owned session events, `GET /sdk.js`; removed `devReadApi`/`DEV_PROJECT_KEY` gate; production rejects `pk_dev_` ingest keys.
  - Why: replace temporary unauthenticated dashboard reads with real sessions; keep ingest (`public_key`+origin) separate from cookie auth.
  - Watch out: empty `allowed_origins` still rejects all ingest; login uses dummy argon2 verify when user missing (timing); throttle resets on process restart.
- 2026-12-06 — Ingest writes `errors[]`: fingerprint → `error_groups` upsert → `errors` insert with `(session_id, batch_seq, batch_idx)` dedupe → bump group/session counts only on new rows. `offset_ms = max(0, ts - started_at)`; empty message → `(no message)`; ts outside ±24h clamped to now; meta JSON ≤ 4 KB.
  - Why: SDK may retry the same seq; counters must not double. Fingerprint is server-only (`normalizeMessage` collapses digits/UUIDs; `firstFrame` strips line/col + query/hash).
  - Watch out: partial unique index requires `ON CONFLICT (…) WHERE session_id IS NOT NULL`. `upsertSession` now returns `started_at` (epoch ms) for offsets.
- 2026-12-06 — `POST /ingest`: zod validate → `public_key` lookup → Origin vs `allowed_origins` → one transaction (session upsert + gzip chunk + errors). Port default 4000; CORS echo only after origin passes (OPTIONS echoes Origin for preflight).
  - Why: SDK sends text/plain to skip preflight; empty `allowed_origins` rejects all; `seq === 0` requires `session` meta; `seq > 0` without a row → 400; cross-project session id → 400 (no leak) via `ON CONFLICT … WHERE project_id` so the other project is never written.
  - Watch out: chunk insert `ON CONFLICT DO NOTHING RETURNING` — only then bump `chunk_count`/`byte_size`. Never SELECT `session_chunks.data` in list queries.
- 2026-12-06 — Depend on `@errorreplay/shared` (`link:../../packages/shared`) for ingest/API contracts and LIMITS.
  - Watch out: shared ships `.ts` source; prefer `tsx` when importing runtime values from it.

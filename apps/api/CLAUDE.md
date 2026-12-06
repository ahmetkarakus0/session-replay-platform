# apps/api

Node.js (Fastify) service.

## Responsibilities
- `POST /ingest`: `public_key` + origin validation, rate limit, payload size limit; chunk and error writes
- Auth: register / login / logout / me (argon2, server-side session via httpOnly cookie)
- Project CRUD (`allowed_origins`, `public_key`)
- Dashboard data endpoints: `GET /errors`, `GET /errors/:group`, `GET /sessions/:id/events`
- Error fingerprint: `sha256(kind + normalizeMessage + firstFrame(stack))` (server-side only)

## Setup
- Stack: Fastify 5, TypeScript, ESM (`"type": "module"`), yarn (`yarn.lock`), entry `src/index.ts`.
- Env: copy `.env.example` → `.env` (`DATABASE_URL`, `PORT` default **4000**, optional `DEV_READ_API`).
- Scripts: `type-check` (`tsc --noEmit`), `dev` (`tsx watch --env-file=.env src/index.ts`), `test` (`tsx --test src/**/*.test.ts`).
- tsconfig: `module: nodenext`, `strict`, `noUncheckedIndexedAccess`, `exactOptionalPropertyTypes`, `verbatimModuleSyntax`, `types: ["node"]`, `rootDir: src`, `outDir: dist`.

## Conventions
- Source lives in `src/`. With `nodenext`, relative imports use the `.js` extension (resolves to `.ts` source).
- Use `import type` for type-only imports (`verbatimModuleSyntax`).
- Shared types come from `packages/shared`, not redefined here.
- App factory: `buildApp({ pool, devReadApi? })` in `index.ts` (tests use Fastify `inject`); `main()` only when run as entry.

## Decisions / Pitfalls
- Native TS execution (`node src/index.ts`) does not load shared runtime constants via symlink; use `tsx`.
- `@errorreplay/shared` is a source-only yarn `link:` dependency (`../../packages/shared`) so edits stay live (yarn `file:` would copy). Zod schemas for ingest live here and are typed as `z.ZodType<IngestRequest>` — never put zod in shared. Under `exactOptionalPropertyTypes`, zod `.optional()` needs a cast (not plain `satisfies`).
- Ingest body is `Content-Type: text/plain` (JSON string); custom parser + `bodyLimit = LIMITS.MAX_BODY_BYTES` → `413 payload_too_large`.
- **TEMP:** `GET /sessions/:id/events` is auth-free and only registered when `devReadApi` is true (`DEV_READ_API` or default on when `NODE_ENV !== "production"`). Replace with cookie auth + ownership check in the auth step; do not ship this gate to production.

## Feature log
- 2026-12-06 — `GET /sessions/:id/events` (dev-only): uuid validate → session exists → `session_chunks` by `seq`, gunzip+parse each, concat → `{ events }`. Gated by `config.devReadApi`.
  - Why: early replay verification before dashboard auth; browser reaches API via Next proxy (no CORS).
  - Watch out: remove/replace this unauthenticated route when cookie auth lands; never SELECT `data` in list queries (this is single-session read).
- 2026-12-06 — Ingest writes `errors[]`: fingerprint → `error_groups` upsert → `errors` insert with `(session_id, batch_seq, batch_idx)` dedupe → bump group/session counts only on new rows. `offset_ms = max(0, ts - started_at)`; empty message → `(no message)`; ts outside ±24h clamped to now; meta JSON ≤ 4 KB.
  - Why: SDK may retry the same seq; counters must not double. Fingerprint is server-only (`normalizeMessage` collapses digits/UUIDs; `firstFrame` strips line/col + query/hash).
  - Watch out: partial unique index requires `ON CONFLICT (…) WHERE session_id IS NOT NULL`. `upsertSession` now returns `started_at` (epoch ms) for offsets.
- 2026-12-06 — `POST /ingest`: zod validate → `public_key` lookup → Origin vs `allowed_origins` → one transaction (session upsert + gzip chunk + errors). Port default 4000; CORS echo only after origin passes (OPTIONS echoes Origin for preflight).
  - Why: SDK sends text/plain to skip preflight; empty `allowed_origins` rejects all; `seq === 0` requires `session` meta; `seq > 0` without a row → 400; cross-project session id → 400 (no leak) via `ON CONFLICT … WHERE project_id` so the other project is never written.
  - Watch out: chunk insert `ON CONFLICT DO NOTHING RETURNING` — only then bump `chunk_count`/`byte_size`. Never SELECT `session_chunks.data` in list queries.
- 2026-12-06 — Depend on `@errorreplay/shared` (`link:../../packages/shared`) for ingest/API contracts and LIMITS.
  - Watch out: shared ships `.ts` source; prefer `tsx` when importing runtime values from it.

# db

PostgreSQL schema and migrations.

## Tables
`users`, `auth_sessions`, `projects`, `sessions`, `session_chunks` (gzip bytea), `errors`, `error_groups` (indexes: `error_groups(project_id, last_seen DESC)`, `errors(group_id, occurred_at DESC)`, `errors(session_id)`).

## Feature log
- 2026-12-06 — Full-stack Docker: root `docker-compose.yml` now also runs a one-shot `migrate` service (Dockerfile target `migrate`: `yarn migrate:up && yarn seed`) that the API waits on (`service_completed_successfully`).
  - Why: `docker compose up --build` must yield a ready DB (schema + dev user/project) with no manual steps; both steps are idempotent so restarts/re-runs are safe.
  - Watch out: the job gets `DATABASE_URL` from env (no `db/.env` in the image; `.dockerignore` excludes `.env`). Seed runs with non-production env so the default password applies; set `SEED_DEV_PASSWORD` to change it. Plain `docker compose up -d postgres` still starts only the DB.
- 2026-12-06 — Seed login: `db/seed/seed.ts` writes a real argon2id hash for `dev@errorreplay.local` (`SEED_DEV_PASSWORD` or local default `devpassword`; refused in production without env). Updates `password_hash` on conflict.
  - Why: existing Dev Project errors remain visible after cookie auth lands.
  - Watch out: production ingest still rejects `pk_dev_` keys; API now serves `/sdk.js`.
- 2026-12-06 — Migration `0002_errors_dedupe.sql`: `errors.batch_seq` / `batch_idx` + partial unique index `(session_id, batch_seq, batch_idx) WHERE session_id IS NOT NULL` for ingest retry idempotency. Has `-- Up` / `-- Down` markers (unlike 0001).
  - Why: SDK retries reuse the same seq; without dedupe, error_groups.count / sessions.error_count would inflate.
- 2026-12-06 — Dev seed (`yarn seed` → `db/seed/seed.ts`): idempotent user `dev@errorreplay.local` + project `Dev Project` with fixed `public_key` `pk_dev_local_0000000000000000` and localhost origins (3000/5173/8080).
  - Why: unblock ingest/SDK/replay; `projects.owner_id` FK requires a user.
  - Watch out: re-running updates `allowed_origins` via `ON CONFLICT (public_key)`. Demo Origin `http://localhost:8080`; dashboard `3000`; API **4000**.
- 2026-12-06 — Migration runner: `node-pg-migrate` (+ `pg`) in `db/package.json` (yarn). Run from `db/`: `yarn migrate:up`, `migrate:down`, `migrate:create <name>`.
  - Config: reads `DATABASE_URL` from `db/.env` (gitignored; copy `db/.env.example`; script passes `--envPath .env`) or from the shell env. Local value: `postgres://replay:replay@localhost:5432/session_replay`. Applied migrations are tracked in the `pgmigrations` table.
  - Watch out: `.env` loading only works because `dotenv` is installed; node-pg-migrate treats it as optional and silently skips `.env` without it. Bare `yarn migrate` just prints usage (use `migrate:up` etc.).
  - Watch out: SQL migrations with no `-- Up Migration` / `-- Down Migration` markers run entirely as "up" and have no down. Add the markers to new files if you want rollback. `0001_init.sql` has none, so `migrate:down` cannot undo it (reset locally with `docker compose down -v`).
- 2026-12-06 — Initial schema `db/migrations/0001_init.sql`: users, auth_sessions, projects, sessions, session_chunks, error_groups, errors (all in one migration, auth included though used later).
  - Why: `sessions.id` is SDK-generated (uuid), so ingest upserts with `ON CONFLICT (id) DO UPDATE` and must verify `project_id` matches before writing. `session_chunks` PK `(session_id, seq)` makes retries idempotent (`ON CONFLICT DO NOTHING`). `auth_sessions` stores only the sha256 of the cookie token. `allowed_origins` defaults to empty and empty means reject all. Everything cascades from `projects`; `errors.session_id` is `SET NULL`.
  - Error grouping: upsert `error_groups` on `(project_id, fingerprint)` (`count+1`, `last_seen`), insert into `errors`, update `sessions.has_error`/`error_count`, all in one transaction. `errors.offset_ms` = `occurred_at - sessions.started_at`.
  - Watch out: never SELECT `session_chunks.data` (TOAST bytea) in list queries; list endpoints use only `sessions`/`errors`. Migrations are plain SQL files `000N_*.sql`; runner is node-pg-migrate (see above).
- 2026-12-06 — Local Postgres via `docker-compose.yml` (repo root): `postgres:17-alpine`, data in named volume `postgres_data`.
  - Defaults: user `replay`, password `replay`, db `session_replay`, port 5432 (override with `POSTGRES_*` env vars). Local dev only.
  - Watch out: `docker compose down` keeps data; `docker compose down -v` deletes the volume and all data.

## Conventions
- Plain SQL migrations `000N_*.sql` via `node-pg-migrate`; new files should include `-- Up` / `-- Down` markers for rollback.
- Seed is idempotent (`ON CONFLICT`); never commit real `.env` (use `.env.example`).
- `yarn.lock` is tracked.

## Decisions / Pitfalls
- Empty `projects.allowed_origins` means reject all ingest Origins.
- `sessions.id` is client-generated UUID; ingest upserts and must verify `project_id`.
- Never SELECT `session_chunks.data` in list queries (TOAST bytea).
- Local Docker defaults: user/password/db `replay` / `session_replay` on 5432; `docker compose down -v` wipes data.

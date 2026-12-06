# db

PostgreSQL schema and migrations.

## Tables (planned)
`users`, `auth_sessions`, `projects`, `sessions`, `session_chunks` (gzip bytea), `errors`, `error_groups`

## Feature log
- 2026-12-06 — Initial schema `db/migrations/0001_init.sql`: users, auth_sessions, projects, sessions, session_chunks, error_groups, errors (all in one migration, auth included though used later).
  - Why: `sessions.id` is SDK-generated (uuid), so ingest upserts with `ON CONFLICT (id) DO UPDATE` and must verify `project_id` matches before writing. `session_chunks` PK `(session_id, seq)` makes retries idempotent (`ON CONFLICT DO NOTHING`). `auth_sessions` stores only the sha256 of the cookie token. `allowed_origins` defaults to empty and empty means reject all. Everything cascades from `projects`; `errors.session_id` is `SET NULL`.
  - Error grouping: upsert `error_groups` on `(project_id, fingerprint)` (`count+1`, `last_seen`), insert into `errors`, update `sessions.has_error`/`error_count`, all in one transaction. `errors.offset_ms` = `occurred_at - sessions.started_at`.
  - Watch out: never SELECT `session_chunks.data` (TOAST bytea) in list queries; list endpoints use only `sessions`/`errors`. Migrations are plain SQL files `000N_*.sql`; no runner chosen yet (node-pg-migrate or a small custom one).
- 2026-12-06 — Local Postgres via `docker-compose.yml` (repo root): `postgres:17-alpine`, data in named volume `postgres_data`.
  - Defaults: user `replay`, password `replay`, db `session_replay`, port 5432 (override with `POSTGRES_*` env vars). Local dev only.
  - Watch out: `docker compose down` keeps data; `docker compose down -v` deletes the volume and all data.

## Conventions
_(To be filled as development progresses)_

## Decisions / Pitfalls
_(To be filled as development progresses)_

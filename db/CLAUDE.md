# db

PostgreSQL schema and migrations.

## Tables (planned)
`users`, `auth_sessions`, `projects`, `sessions`, `session_chunks` (gzip bytea), `errors`, `error_groups`

## Feature log
- 2026-12-06 — Local Postgres via `docker-compose.yml` (repo root): `postgres:17-alpine`, data in named volume `postgres_data`.
  - Defaults: user `replay`, password `replay`, db `session_replay`, port 5432 (override with `POSTGRES_*` env vars). Local dev only.
  - Watch out: `docker compose down` keeps data; `docker compose down -v` deletes the volume and all data.

## Conventions
_(To be filled as development progresses)_

## Decisions / Pitfalls
_(To be filled as development progresses)_

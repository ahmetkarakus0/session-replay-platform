# CLAUDE.md (Root / Memory Bank Index)

Mini session replay + error tracking platform. An SDK added to the browser via a script tag captures DOM/click/console errors and sends them to the ingest service. From the dashboard, the user session at the moment of the error can be watched like a video.

**Stack:** TypeScript (everywhere), Next.js, Node.js (Fastify), PostgreSQL, rrweb. Monorepo.

## How you should work (IMPORTANT)

This file is only a **routing/index** file. Detailed information lives in each folder's own `CLAUDE.md`.

1. Read this file first.
2. Find which folder the work belongs to in the table below.
3. **Only read that folder's `CLAUDE.md`.** Do not read unrelated folders' files.
4. If the work affects multiple folders (e.g. event payload changes), only read the affected folders' and `packages/shared`'s files.
5. When done, add lasting knowledge you learned (decisions, conventions, pitfalls) to the relevant folder's `CLAUDE.md`. If this file or the folder table changes, update this file too.

## Memory update rule (MANDATORY after every feature)

After finishing any feature, before reporting it as done, run the `update-memory-bank` skill (`.claude/skills/update-memory-bank/SKILL.md`) and follow it exactly.

- **Log** logic/core changes (data flow, API contracts, schema, auth, validation, algorithms, config, pitfalls) in the affected folder's `CLAUDE.md` under a `## Feature log` section.
- **Do not log** non-logic changes (UI styling, layout, copy, colors, spacing, renames, refactors with no behavior change).
- If nothing qualifies, state "No CLAUDE.md update needed: <reason>" in the final message. Never skip silently.
- Update this root file only if the folder map or Current status changes.

## Folder map

| Folder | Contents | When to read |
|---|---|---|
| `packages/sdk` | Browser SDK. rrweb recording, error capture (onerror, unhandledrejection, console), batch sending. Built with tsup as a single IIFE file (`sdk.js`), used via `<script>` | SDK, recording, error capture, privacy/masking, build output |
| `packages/shared` | Shared TypeScript types between SDK, API, and web (event payload, API contracts) | Payload/type changes, API contract |
| `apps/api` | Node.js (Fastify) service: `POST /ingest`, auth endpoints, project CRUD, dashboard data endpoints | Backend, ingest, auth, rate limit, DB queries |
| `apps/web` | Next.js dashboard: login/register, project management, error list/detail, replay player | Frontend, pages, replay UI, auth `proxy.ts` |
| `db` | PostgreSQL schema and migrations | Table/schema/migration changes |
| `docs` | Demo video (`demo.webm`) embedded in the root README | README media only |
| root (`Dockerfile`, `docker-compose.yml`, `.dockerignore`) | One-command full stack: `docker compose up --build` (postgres → migrate/seed job → api → web, + sdk demo) | Docker/Compose, container env, ports |

## Project-wide short rules

- Language: TypeScript, `strict` on. Do not use `any`.
- Shared types are defined in `packages/shared`, not copied.
- Auth: cookie-based server-side session (httpOnly) for the dashboard. SDK ingest uses `public_key` + origin checks. Do not mix the two surfaces.
- Privacy default: inputs are recorded masked. Do not make changes that loosen this.
- No team/role/permission system. Each project belongs to a single user.

## Out of MVP scope (do not suggest or add)

Teams/roles, password reset, email verification, OAuth, source maps, network request recording, sampling, S3 storage, alerts, npm package publishing, distributed (Redis) rate limiting.

## Current status

- [x] Shared contracts + DB schema/seed
- [x] Ingest API + SDK recording/errors
- [x] Dashboard auth, projects, errors, replay
- [x] Hardening/polish (rate limits, quotas, masking tests, README, LICENSE)
- [x] Docker: single-command stack (`docker compose up --build`)

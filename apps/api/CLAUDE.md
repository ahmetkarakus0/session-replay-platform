# apps/api

Node.js (Fastify) service.

## Responsibilities
- `POST /ingest`: `public_key` + origin validation, rate limit, payload size limit; chunk and error writes
- Auth: register / login / logout / me (argon2, server-side session via httpOnly cookie)
- Project CRUD (`allowed_origins`, `public_key`)
- Dashboard data endpoints: `GET /errors`, `GET /errors/:group`, `GET /sessions/:id/events`
- Error fingerprint: `hash(message + first frame of stack)`

## Conventions
_(To be filled as development progresses)_

## Decisions / Pitfalls
_(To be filled as development progresses)_

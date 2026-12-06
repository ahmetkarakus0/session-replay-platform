# apps/api

Node.js (Fastify) service.

## Responsibilities
- `POST /ingest`: `public_key` + origin validation, rate limit, payload size limit; chunk and error writes
- Auth: register / login / logout / me (argon2, server-side session via httpOnly cookie)
- Project CRUD (`allowed_origins`, `public_key`)
- Dashboard data endpoints: `GET /errors`, `GET /errors/:group`, `GET /sessions/:id/events`
- Error fingerprint: `hash(message + first frame of stack)`

## Setup
- Stack: Fastify 5, TypeScript, ESM (`"type": "module"`), yarn (`yarn.lock`), entry `src/index.ts` (currently a hello-world server on port 3000).
- Scripts: `type-check` (`tsc --noEmit`), `dev` (`node src/index.ts`, relies on Node's native TS type stripping; `tsx` is installed as an alternative).
- tsconfig: `module: nodenext`, `strict`, `noUncheckedIndexedAccess`, `exactOptionalPropertyTypes`, `verbatimModuleSyntax`, `rootDir: src`, `outDir: dist`.

## Conventions
- Source lives in `src/`. With `nodenext`, relative imports must include the `.ts`/`.js` extension.
- Use `import type` for type-only imports (`verbatimModuleSyntax`).
- Shared types come from `packages/shared`, not redefined here.

## Decisions / Pitfalls
- `tsconfig.json` has `"types": []`, so Node globals are only typed via transitive imports. If `process`/`Buffer` errors appear, set `"types": ["node"]`.
- Native TS execution (`node src/index.ts`) does not support enums/namespaces/parameter properties; use `tsx` if needed.
- `@errorreplay/shared` is a source-only yarn `link:` dependency (`../../packages/shared`) so edits stay live (yarn `file:` would copy). Importing its runtime constants needs `tsx` (or equivalent), not plain `node` type-stripping alone. Zod schemas for ingest belong here and should `satisfies` shared types — never put zod in shared.

## Feature log
- 2026-12-06 — Depend on `@errorreplay/shared` (`link:../../packages/shared`) for ingest/API contracts and LIMITS.
  - Watch out: shared ships `.ts` source; prefer `tsx` when importing runtime values from it.

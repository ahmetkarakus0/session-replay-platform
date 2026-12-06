# apps/web

Next.js dashboard.

## Responsibilities
- Register/login pages, middleware-protected dashboard
- Project creation + copyable `<script>` snippet
- Error list (grouped), error detail (stack trace + related sessions)
- Replay player (rrweb-player): jump to error (~10s before), speed control, timeline markers, console panel

## Conventions
- Shared DTOs/types come from `@errorreplay/shared`, not redefined here.

## Decisions / Pitfalls
- `@errorreplay/shared` is linked via `file:../../packages/shared` and listed in `next.config.ts` `transpilePackages` (package has no build step).

## Feature log
- 2026-12-06 — Depend on `@errorreplay/shared`; enable `transpilePackages` so Next can compile its TS source.
  - Why: shared is source-only (no emit); Next must transpile it.

# apps/web

Next.js dashboard.

## Responsibilities
- Register/login pages, middleware-protected dashboard
- Project creation + copyable `<script>` snippet
- Error list (grouped), error detail (stack trace + related sessions)
- Replay player (rrweb-player): jump to error (~10s before), speed control, timeline markers, console panel

## Conventions
- Shared DTOs/types come from `@errorreplay/shared` (via `src/lib/shared.ts` re-exports), not redefined here.
- Replay UI is client-only (`rrweb-player` dynamic import); wrap `useSearchParams` in `<Suspense>`.

## Decisions / Pitfalls
- `@errorreplay/shared` is linked via `file:../../packages/shared` and listed in `next.config.ts` `transpilePackages` (package has no build step).
- Set `turbopack.root` to the monorepo root so Turbopack can follow the `file:` link into `packages/shared` (apps/web's own lockfile would otherwise make apps/web the root).
- Turbopack does not remap NodeNext `./x.js` → `./x.ts` inside shared; web imports shared through `src/lib/shared.ts` (direct `.ts` paths) instead of the package entry.
- Replay events are fetched via Next route handler proxy (`/api/replay/[id]` → `${API_URL}/sessions/:id/events`, `cache: "no-store"`) so the browser never talks to the API directly (no CORS; later cookie forward is easy). `API_URL` defaults to `http://localhost:4000`.
- `rrweb-player` pinned to **2.3.1** (matches SDK `@rrweb/record` / shared `@rrweb/types`).

## Feature log
- 2026-12-06 — `/replay` early player: session id input/`?session=`, proxy fetch, rrweb-player, `er:error`/`er:console` marker list with jump (~10s before).
  - Why: prove record→ingest→store→replay before dashboard lists/auth.
  - Watch out: need ≥2 events + one full snapshot (type 2) or player is skipped with a clear message; keep player client-only.
- 2026-12-06 — Depend on `@errorreplay/shared`; enable `transpilePackages` so Next can compile its TS source.
  - Why: shared is source-only (no emit); Next must transpile it.

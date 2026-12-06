# apps/web

Next.js dashboard.

## Responsibilities
- Register/login pages, `proxy.ts` optimistic cookie gate, real auth via API + `session-expired` clear
- Project creation + copyable `<script>` snippet (`SDK_URL`)
- Error list (grouped), error detail (stack trace + related sessions) under `/projects/[id]/errors…`
- Replay player (rrweb-player): jump to error (~10s before), speed control, timeline markers, console panel

## Conventions
- Shared DTOs/types come from `@errorreplay/shared` (via `src/lib/shared.ts` re-exports), not redefined here.
- Replay UI is client-only (`rrweb-player` dynamic import); wrap `useSearchParams` in `<Suspense>`.
- Server data for lists/details: `src/lib/api.ts` (`server-only`) fetches API with `cache: "no-store"` and forwards `er_session`; wrap uncached/`cookies()` reads in `<Suspense>` (Cache Components). Await dynamic `params` inside the Suspense child, not the page shell.
- Auth mutations are Server Actions that call the API, parse `Set-Cookie` (`parseSetCookie` / `headers.getSetCookie()`), and re-set `er_session` on the Next origin.

## Decisions / Pitfalls
- `@errorreplay/shared` is linked via `file:../../packages/shared` and listed in `next.config.ts` `transpilePackages` (package has no build step).
- Set `turbopack.root` to the monorepo root so Turbopack can follow the `file:` link into `packages/shared` (apps/web's own lockfile would otherwise make apps/web the root).
- Turbopack does not remap NodeNext `./x.js` → `./x.ts` inside shared; web imports shared through `src/lib/shared.ts` (direct `.ts` paths) instead of the package entry.
- Replay events are fetched via Next route handler proxy (`/api/replay/[id]` → `${API_URL}/sessions/:id/events`, forwards Cookie, `cache: "no-store"`) so the browser never talks to the API directly. `API_URL` defaults to `http://localhost:4000`.
- `proxy.ts` (not middleware): redirects to `/login` when `er_session` is missing; does **not** bounce away from `/login` when cookie present (avoids stale-cookie loops). Real rejection is `401` → `/session-expired` (clears cookie) → `/login`.
- `rrweb-player` pinned to **2.3.1** (matches SDK `@rrweb/record` / shared `@rrweb/types`).
- Jump-to-error uses **epoch ms** query `t` (`/replay?session=&t=`): player offset = `t − events[0].timestamp`, then `goto(max(0, offset − 10_000))`. Do not use DB `offset_ms` for seeking (different base: session.started_at).

## Feature log
- 2026-12-06 — Docker image (`Dockerfile` target `web`): `npm ci` + `next build` + `next start`; in Compose `API_URL=http://api:4000` (server-side, internal) while `SDK_URL` stays browser-facing (`http://localhost:4000`).
  - Why: single-command stack. `next build` type-checks, which exposed an existing failure: `rrweb-player` typings extend Svelte's `SvelteComponent` but `svelte` isn't installed, so `$set` was untyped; `ReplayPlayer.tsx` now uses a local `Player` type adding `$set`.
  - Watch out: the build needs `packages/shared` deps installed (`@rrweb/types`) — the Dockerfile runs `yarn install` there first. Auth cookie is `Secure` under `next start` (NODE_ENV=production); fine on `http://localhost` in Chrome/Firefox.
- 2026-12-06 — Root chrome: hide nav on `/login` `/register` via `AppHeaderGate` (`usePathname`) wrapped in `<Suspense fallback={<AppHeader />}>`; page `children` stay outside the boundary.
  - Why: Cache Components blocks `usePathname` in the root layout without a Suspense boundary; wrapping only the header leaf keeps the shell non-empty.
  - Watch out: do not put `{children}` inside the pathname Suspense fallback.
- 2026-12-06 — Auth + projects UI: `/login` `/register`, `proxy.ts`, cookie forward in `lib/api` + replay proxy, `/projects` CRUD/snippet, errors under `/projects/[id]/errors*`, `/session-expired` clears stale cookie.
  - Why: wire dashboard to cookie sessions; optimistic gate in proxy, authoritative check on API 401.
  - Watch out: Server Actions must re-set `er_session` on the Next origin from API `Set-Cookie`; `cookies()` readers need Suspense under cacheComponents.
- 2026-12-06 — Dashboard shell: error groups + detail (occurrences + related sessions + Watch links), console panel synced via `ui-update-current-time`, `t` seek on replay.
  - Watch out: `skipInactive: true` can skew wall-clock vs player time; confirm jump via console markers.
- 2026-12-06 — `/replay` early player: session id input/`?session=`, proxy fetch, rrweb-player, `er:error`/`er:console` marker list with jump (~10s before).
  - Watch out: need ≥2 events + one full snapshot (type 2) or player is skipped with a clear message; keep player client-only.
- 2026-12-06 — Depend on `@errorreplay/shared`; enable `transpilePackages` so Next can compile its TS source.
  - Why: shared is source-only (no emit); Next must transpile it.

# packages/shared

Shared TypeScript types and constants between SDK, API, and web: event payload, ingest contract, API response types. No runnable logic beyond constants.

Package name: `@errorreplay/shared`. Consumed as **source** (no build step): `main`/`types`/`exports` point at `src/index.ts`. Next uses `transpilePackages`; API/SDK should resolve via `tsx`/bundler, not plain Node compile of published JS.

## Responsibilities
- Shared types as the single source of truth
- Protocol constants and ingest/API contracts
- Keep runtime dependencies minimal (only `@rrweb/types` via `import type` — erased at compile; affects SDK size)

## Layout
```
src/
  index.ts       # re-exports
  constants.ts   # PROTOCOL_VERSION, LIMITS, CUSTOM_EVENT
  events.ts      # ReplayEvent, ErrorKind, custom-event payloads
  ingest.ts      # POST /ingest request/response
  api.ts         # dashboard DTOs + auth shapes
```

## Conventions
- **No runtime deps** beyond type-only `@rrweb/types`. **No zod here** — validation schemas live in `apps/api` and are typed as `z.ZodType<…>` against these types (plain `satisfies` breaks under `exactOptionalPropertyTypes`) so the SDK bundle stays free of zod.
- Relative imports use `.js` extensions (nodenext / ESM).
- Do not copy rrweb event shapes; alias `eventWithTime` as `ReplayEvent`.
- Dates: epoch ms on ingest, ISO strings on dashboard API responses.
- Error kinds: `js | promise | console | manual` only (`network` is out of MVP).

## Decisions / Pitfalls
- **`publicKey` is in the body**, not a header — `sendBeacon` cannot set custom headers. Ingest body is sent as `Content-Type: text/plain` JSON string to avoid CORS preflight; API parses it.
- **Single envelope**: events + errors in one batch (`IngestRequest`) so ordering/transactions stay simple.
- **`v` (protocol version) from day one** — embedded SDKs age slowly; server must recognize old formats.
- **Errors travel twice**: `errors[]` for DB rows, and an `er:error` rrweb custom event for player timeline markers. Server computes `offset_ms` as `ts - session.startedAt`.
- **LIMITS are documentation/constants only** here; enforcement is API-side with zod. Never trust client-enforced limits.
- Do not add a build step or publish this package (out of MVP).

## Feature log
- 2026-12-06 — `IngestErrorCode` adds `quota_exceeded` (session chunk/byte caps; SDK must not retry).
  - Watch out: additive only — older SDKs treat unknown codes as retryable; current SDK lists it as fatal.
- 2026-12-06 — Auth/project contracts: `RegisterRequest`/`LoginRequest`, `AuthErrorCode`, `CreateProjectRequest`/`UpdateProjectRequest`, `ProjectListResponse` (additive; zod stays in API).
  - Watch out: dashboard ownership is `owner_id` on the API; ingest still uses `publicKey` in body, not cookies.
- 2026-12-06 — Dashboard DTOs: `ErrorGroupListResponse`; `ErrorGroupDetail.sessions: SessionListItem[]`. Occurrence `id`/`offsetMs` are numbers (API must coerce pg bigint strings).
  - Watch out: jump-to-replay uses occurrence `occurredAt` epoch ms, not `offsetMs` (different time bases).
- 2026-12-06 — `SessionEventsResponse` consumed by API `GET /sessions/:id/events`: chunks ordered by `seq`, gunzipped server-side, returned as flat `{ events: ReplayEvent[] }` JSON (not gzipped to the client).
  - Watch out: web Turbopack cannot follow package-entry NodeNext `.js` imports; web re-exports via `apps/web/src/lib/shared.ts` until that is fixed.
- 2026-12-06 — Initial `@errorreplay/shared` package: constants, ReplayEvent/ErrorKind, ingest + dashboard API contracts; wired into `apps/api` (`link:`) and `apps/web` (`file:` + `transpilePackages`).
  - Why: single source of truth before SDK/ingest implementation; source-only so SDK bundle stays tiny and zod stays out.
  - Watch out: no zod in this package; `publicKey` must stay in body for sendBeacon; yarn must use `link:` (not `file:`) or the install copies and goes stale. SDK (`packages/sdk`) and API both consume this package.

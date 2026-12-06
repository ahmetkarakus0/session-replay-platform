# packages/sdk

Browser SDK. Used via `<script src=".../sdk.js" data-key="pk_xxx">`. Build: tsup, single minified IIFE file (`dist/sdk.js`).

## Responsibilities
- DOM snapshot/mutation, click, scroll, input recording via rrweb (`@rrweb/record`)
- Batch + flush (interval, size/count thresholds, `visibilitychange` / `pagehide`, `sendBeacon`)
- Session id / seq persistence (`sessionStorage` key `er_session`)
- Global API: `ErrorReplay.identify(userId)` (→ `userRef` on envelopes)
- Capture `onerror` / `unhandledrejection` / `console` / `captureException` — **not yet** (step 4)

## Layout
```
src/
  index.ts       # script-tag boot, global ErrorReplay, lifecycle listeners
  config.ts      # data-key / data-endpoint
  session.ts     # UUID session + seq + idle rotation
  recorder.ts    # @rrweb/record wrapper (masking defaults)
  buffer.ts      # event accumulation + flush triggers
  transport.ts   # envelope, ordered queue, fetch/beacon, retry
demo/            # static page on :8080 (`yarn demo`)
```

## Conventions
- Yarn package; `@errorreplay/shared` via `link:../../packages/shared`. Runtime constants (`PROTOCOL_VERSION`, `LIMITS`) are value imports; types are `import type`.
- Ingest body: `JSON.stringify(IngestRequest)` with `Content-Type: text/plain` (no CORS preflight). `publicKey` is in the body.
- Privacy hard defaults: `maskAllInputs: true`, `blockSelector: "[data-no-record]"` — do not add knobs that loosen this.
- SDK errors are swallowed (`try/catch` + `console.debug`); never rethrow into the host page.
- Tests: `node:test` via `tsx --test` on pure modules (no DOM/rrweb).

## Decisions / Pitfalls
- Use **`@rrweb/record@2.3.1`** (matches `@rrweb/types`), not the full `rrweb` package — keeps the replayer out of the IIFE (~27 KB gzip vs ~66 KB).
- tsup IIFE would emit `*.global.js`; `outExtension` forces `dist/sdk.js`. `noExternal` must include `@rrweb/record` and `@errorreplay/shared` or the bundle omits them.
- `seq` is assigned at send time and only advanced on success; retries reuse the same `seq` + body. Seq 0 must succeed before later chunks are useful (API 400 if session unknown).
- `sendBeacon` ~64 KB cap → split at 60 KB when flushing on hide; fall back to `fetch({ keepalive: true })` if beacon refuses / payload still too large.
- API does not serve `/sdk.js` yet — demo uses `data-endpoint="http://localhost:4000/ingest"` and serves the bundle from `packages/sdk/demo` on port 8080 (allowed origin in seed).

## Feature log
- 2026-12-06 — SDK core: script-tag boot (`data-key` / `data-endpoint`), rrweb recording with masked inputs, sessionStorage session/seq, batch+flush transport (ordered queue, exponential retry, beacon on hide), `ErrorReplay.identify`, tsup IIFE `dist/sdk.js`, demo on :8080.
  - Why: end-to-end ingest path before error capture (step 4) and replay UI (step 5).
  - Watch out: wrong/unknown `publicKey` fails fatally after one console warn; page stays quiet. Idle 30m rotates session. Queue memory cap ~5 MB drops oldest and rotates if seq 0 was lost.

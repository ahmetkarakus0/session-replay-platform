# ErrorReplay

Mini session replay + error tracking platform. Add a browser SDK via a script tag; it records DOM/clicks/console errors and sends them to the ingest API. From the dashboard you can watch the user session around an error like a video.

[screen-capture.webm](https://github.com/user-attachments/assets/4be8be61-5261-4226-8248-9fad87c509d7)


**Stack:** TypeScript, Next.js, Node.js (Fastify), PostgreSQL, rrweb.

## Demo

<video src="docs/demo.webm" controls muted playsinline width="100%">
  <a href="docs/demo.webm">▶ Watch the demo video</a>
</video>


```mermaid
flowchart LR
  SDK["Browser SDK<br/>rrweb + errors"] -->|POST /ingest<br/>text/plain| API["Fastify API"]
  API --> PG[(PostgreSQL)]
  Web["Next.js dashboard"] -->|cookie session| API
  Web -->|GET events| API
  Web --> Player["rrweb player"]
```

## Quickstart (Docker — single command)

**Prerequisite:** Docker with Compose v2. Nothing else (no Node/Yarn needed).

```bash
docker compose up --build
```

This builds the images and starts everything in order: Postgres → migrations + seed (one-shot `migrate` job) → API → dashboard, plus the SDK demo.

| Service | URL | What |
|---------|-----|------|
| Web dashboard | http://localhost:3000 | Next.js (`apps/web`) |
| API | http://localhost:4000 | Fastify, also serves `/sdk.js` |
| SDK demo | http://localhost:8080 | Static demo page, preconfigured with the seeded key |
| Postgres | localhost:5432 | user/password/db: `replay` / `replay` / `session_replay` |

Log in at http://localhost:3000 with `dev@errorreplay.local` / `devpassword`, then open the demo page, trigger an error, and watch the session from the dashboard.

Useful commands:

```bash
docker compose up --build -d    # run in background
docker compose logs -f api web  # follow logs
docker compose down             # stop, keep data
docker compose down -v          # stop and wipe the database volume
```

Configuration (optional, via shell env or a root `.env` file): `POSTGRES_USER`, `POSTGRES_PASSWORD`, `POSTGRES_DB`, `POSTGRES_PORT`, `API_PORT`, `WEB_PORT`, `DEMO_PORT`, `SEED_DEV_PASSWORD`, `WEB_ORIGIN`, `SDK_URL`, `API_NODE_ENV`.

Notes:
- The API runs with `NODE_ENV=development` in Compose so the seeded `pk_dev_` key is accepted (production rejects it). Local/dev defaults only — change credentials before exposing anything.
- If you change `WEB_PORT`/`API_PORT`, also set `WEB_ORIGIN` and `SDK_URL` to the browser-facing URLs, and add the new demo/dashboard origins to the project's allowed origins.
- The web container reaches the API at `http://api:4000` (internal); the browser/SDK use `http://localhost:4000`.
- The Dockerfile is a single multi-target file (`sdk-build`, `api`, `migrate`, `web`, `demo`).

## Local development (without Docker for the apps)

**Prerequisites:** Node 24+ (see `.nvmrc`), Docker (for Postgres), Yarn Classic (API/SDK/db), npm (web).

1. **Postgres only**
   ```bash
   docker compose up -d postgres
   ```

2. **Migrate + seed** (from `db/`)
   ```bash
   cp .env.example .env
   yarn
   yarn migrate:up
   yarn seed
   ```
   Seed login: `dev@errorreplay.local` / `devpassword`  
   (override with `SEED_DEV_PASSWORD`; required when `NODE_ENV=production`)

3. **API** (from `apps/api/`)
   ```bash
   cp .env.example .env
   yarn
   yarn dev
   ```

4. **SDK** (from `packages/sdk/`)
   ```bash
   yarn
   yarn build
   yarn demo   # http://localhost:8080
   ```

5. **Web** (from `apps/web/`)
   ```bash
   cp .env.example .env.local
   npm install
   npm run dev
   ```

Optional: `node scripts/check-all.mjs` from the repo root runs type-check/tests/lint across packages.

## SDK usage

```html
<script
  src="http://localhost:4000/sdk.js"
  data-key="pk_…"
  data-endpoint="http://localhost:4000/ingest"
></script>
```

- `data-key` (required): project `public_key`
- `data-endpoint` (optional): defaults to `{scriptOrigin}/ingest`

Global API after load:

```js
ErrorReplay.identify("user-123");
ErrorReplay.captureException(err, { source: "checkout" });
```

Demo page: `http://localhost:8080/?key=pk_…&endpoint=http://localhost:4000/ingest`

## Privacy / masking

Defaults are hard — nothing in `data-*` turns masking off:

| Mechanism | Behavior |
|-----------|----------|
| Inputs | All input types masked (`maskAllInputs`) |
| `[data-no-record]` | Subtree blocked from the snapshot |
| `[data-mask]` | Text content masked |

Verify with canaries: type `CANARY-…` on the demo page, flush, then from `apps/api`:

```bash
yarn scan:masking latest CANARY-…
```

## Security model

| Surface | Auth |
|---------|------|
| Ingest `POST /ingest` | `publicKey` in body + `Origin` allowlist + rate limits + quotas |
| Dashboard | httpOnly `er_session` cookie (argon2id passwords) |

- Empty `allowed_origins` rejects all ingest.
- Production rejects `pk_dev_` keys.
- Ingest rate limits are **in-process** (not shared across instances): `INGEST_RATE_PER_IP` / `INGEST_RATE_PER_KEY`.
- Session quotas: `MAX_CHUNKS_PER_SESSION`, `MAX_BYTES_PER_SESSION`.
- `TRUST_PROXY`: leave `false` unless you know the hop count — wrong values enable IP spoofing.

## Environment variables (API)

| Variable | Default | Notes |
|----------|---------|-------|
| `DATABASE_URL` | (required) | Postgres connection string |
| `PORT` | `4000` | |
| `NODE_ENV` | | `production` enables Secure cookies + rejects `pk_dev_` |
| `WEB_ORIGIN` | | CSRF Origin check for JSON mutations |
| `TRUST_PROXY` | `false` | `true` / hop count |
| `INGEST_RATE_PER_IP` | `120` | /minute |
| `INGEST_RATE_PER_KEY` | `1200` | /minute |
| `MAX_CHUNKS_PER_SESSION` | `5000` | |
| `MAX_BYTES_PER_SESSION` | `52428800` | 50 MB |
| `SDK_DIST_PATH` | `../../packages/sdk/dist/sdk.js` | Served at `GET /sdk.js` |

## Scripts

| Where | Command | Purpose |
|-------|---------|---------|
| `db/` | `yarn migrate:up` | Apply migrations |
| `db/` | `yarn seed` | Dev user + project |
| `apps/api/` | `yarn dev` | API on :4000 |
| `apps/api/` | `yarn test` | API tests |
| `apps/api/` | `yarn scan:masking …` | Canary scan of stored chunks |
| `packages/sdk/` | `yarn build` | IIFE `dist/sdk.js` |
| `packages/sdk/` | `yarn demo` | Static demo :8080 |
| `packages/sdk/` | `yarn test` | Unit + DOM masking tests |
| `apps/web/` | `npm run dev` | Dashboard :3000 |
| root | `node scripts/check-all.mjs` | All checks |

## Folder structure

```
apps/api       Fastify: ingest, auth, projects, errors, sessions, /sdk.js
apps/web       Next.js dashboard + rrweb player
packages/sdk   Browser SDK (tsup IIFE) + demo
packages/shared  Shared TypeScript contracts (source-only)
db             Migrations + seed
docs           Demo video (docs/demo.webm)
Dockerfile     Multi-target image build (api, migrate, web, demo)
docker-compose.yml  One-command full stack
.claude/       Claude Code skills/hooks (memory-bank workflow)
```

## Claude Code / memory bank

This repo keeps a **memory bank** in per-folder `CLAUDE.md` files. After behavior changes, run the `update-memory-bank` skill so logic decisions stay documented. `.claude/settings.local.json` is gitignored; the rest of `.claude/` is intentional.

## MVP scope / out of scope

**In:** script-tag SDK, ingest with origin checks, cookie auth, project CRUD, error groups, session replay, privacy defaults, rate limits/quotas.

**Out:** teams/roles, password reset, email verification, OAuth, source maps, network recording, sampling, S3, alerts, npm publishing, distributed (Redis) rate limiting.

## License

MIT — see [LICENSE](./LICENSE).

# Session Replay Platform

Mini session replay + error tracking. Browser SDK captures DOM/clicks/console errors; the dashboard lets you watch the session around an error.

## Local setup

1. Start Postgres: `docker compose up -d`
2. Migrate + seed (from `db/`):
   ```bash
   yarn migrate:up
   yarn seed
   ```
   Seed login: `dev@errorreplay.local` / `devpassword`  
   (override with `SEED_DEV_PASSWORD`; required when `NODE_ENV=production`)
3. API (`apps/api`): copy `.env.example` → `.env`, then `yarn dev` (port 4000)
4. SDK: `yarn build` then optional `yarn demo` (port 8080)
5. Web (`apps/web`): copy `.env.example` → `.env.local`, then `npm run dev` (port 3000)

## Notes

- Ingest auth is `public_key` + origin (not the dashboard cookie).
- Production rejects `pk_dev_` ingest keys.
- Snippet: `<script src="{SDK_URL}/sdk.js" data-key="pk_..."></script>`

-- 0001_init.sql
CREATE EXTENSION IF NOT EXISTS citext;

-- AUTH
CREATE TABLE users (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  email         citext NOT NULL UNIQUE,
  password_hash text   NOT NULL,                 -- argon2
  created_at    timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE auth_sessions (
  token_hash text PRIMARY KEY,                   -- cookie'deki token'ın sha256'sı
  user_id    uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  expires_at timestamptz NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX ON auth_sessions (user_id);
CREATE INDEX ON auth_sessions (expires_at);      -- süresi dolanları temizlemek için

-- PROJECTS
CREATE TABLE projects (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id        uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  name            text NOT NULL,
  public_key      text NOT NULL UNIQUE,          -- 'pk_...' ; SDK'da açıkta
  allowed_origins text[] NOT NULL DEFAULT '{}',  -- boşsa tüm origin'ler reddedilir
  created_at      timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX ON projects (owner_id);

-- REPLAY
CREATE TABLE sessions (
  id           uuid PRIMARY KEY,                 -- SDK üretir (crypto.randomUUID)
  project_id   uuid NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  started_at   timestamptz NOT NULL,
  last_seen_at timestamptz NOT NULL,             -- her chunk'ta güncellenir
  url          text,                             -- ilk sayfa
  user_agent   text,
  user_ref     text,                             -- identify(userId) değeri
  has_error    boolean NOT NULL DEFAULT false,
  error_count  int     NOT NULL DEFAULT 0,
  chunk_count  int     NOT NULL DEFAULT 0,
  byte_size    bigint  NOT NULL DEFAULT 0
);
CREATE INDEX ON sessions (project_id, started_at DESC);
CREATE INDEX ON sessions (project_id, started_at DESC) WHERE has_error;

CREATE TABLE session_chunks (
  session_id  uuid NOT NULL REFERENCES sessions(id) ON DELETE CASCADE,
  seq         int  NOT NULL,                     -- SDK'nın artan chunk numarası
  data        bytea NOT NULL,                    -- gzip(JSON rrweb event dizisi)
  event_count int  NOT NULL,
  first_ts    bigint NOT NULL,                   -- epoch ms
  last_ts     bigint NOT NULL,
  PRIMARY KEY (session_id, seq)                  -- retry'da idempotent insert
);

-- HATALAR
CREATE TABLE error_groups (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  project_id  uuid NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  fingerprint text NOT NULL,                     -- hash(message + ilk stack frame)
  type        text NOT NULL,                     -- 'js' | 'promise' | 'console' | 'manual'
  message     text NOT NULL,
  first_seen  timestamptz NOT NULL,
  last_seen   timestamptz NOT NULL,
  count       int NOT NULL DEFAULT 1,
  UNIQUE (project_id, fingerprint)
);
CREATE INDEX ON error_groups (project_id, last_seen DESC);

CREATE TABLE errors (                            -- tek tek oluşumlar
  id         bigserial PRIMARY KEY,
  group_id   uuid NOT NULL REFERENCES error_groups(id) ON DELETE CASCADE,
  project_id uuid NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  session_id uuid REFERENCES sessions(id) ON DELETE SET NULL,
  occurred_at timestamptz NOT NULL,
  offset_ms  bigint,                             -- oturum başından beri ms; player'da atlamak için
  message    text NOT NULL,
  stack      text,
  url        text,
  meta       jsonb NOT NULL DEFAULT '{}'         -- console args, browser vb.
);
CREATE INDEX ON errors (group_id, occurred_at DESC);
CREATE INDEX ON errors (session_id);
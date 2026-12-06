import { gzipSync } from "node:zlib";
import type { CapturedError, IngestRequest, ReplayEvent } from "@errorreplay/shared";
import { LIMITS } from "@errorreplay/shared";
import type { Pool, PoolClient } from "../db.js";
import { fingerprintError } from "./fingerprint.js";

export interface ProjectRow {
  id: string;
  allowed_origins: string[];
}

export async function findProjectByKey(
  db: Pool | PoolClient,
  publicKey: string,
): Promise<ProjectRow | null> {
  const { rows } = await db.query<ProjectRow>(
    `SELECT id, allowed_origins FROM projects WHERE public_key = $1`,
    [publicKey],
  );
  return rows[0] ?? null;
}

export class SessionProjectMismatchError extends Error {
  constructor() {
    super("session belongs to another project");
    this.name = "SessionProjectMismatchError";
  }
}

export class SessionNotFoundError extends Error {
  constructor() {
    super("session not found");
    this.name = "SessionNotFoundError";
  }
}

function eventTimestamps(events: ReplayEvent[]): { firstTs: number; lastTs: number } {
  let firstTs = Infinity;
  let lastTs = -Infinity;
  for (const ev of events) {
    if (ev.timestamp < firstTs) firstTs = ev.timestamp;
    if (ev.timestamp > lastTs) lastTs = ev.timestamp;
  }
  return { firstTs, lastTs };
}

const TS_SKEW_MS = 24 * 60 * 60 * 1000;

/** Clamp client timestamps and fill empty messages before persistence. */
export function normalizeCapturedError(
  err: CapturedError,
  now = Date.now(),
): CapturedError {
  const message = err.message.trim() || "(no message)";
  let ts = err.ts;
  if (!Number.isFinite(ts) || Math.abs(ts - now) > TS_SKEW_MS) {
    ts = now;
  }
  const out: CapturedError = {
    kind: err.kind,
    message: message.slice(0, LIMITS.MAX_MESSAGE_LEN),
    ts,
    url: err.url.slice(0, 8_000),
  };
  if (err.stack !== undefined) {
    out.stack = err.stack.slice(0, LIMITS.MAX_STACK_LEN);
  }
  if (err.meta !== undefined) {
    out.meta = err.meta;
  }
  return out;
}

/**
 * Upsert session row. seq === 0 requires session meta (caller ensures).
 * Returns session `started_at` as epoch ms for offset_ms calculation.
 */
export async function upsertSession(
  client: PoolClient,
  projectId: string,
  body: IngestRequest,
): Promise<number> {
  if (body.seq === 0) {
    const meta = body.session;
    if (!meta) {
      throw new Error("session meta required for seq === 0");
    }

    const startedAt = new Date(meta.startedAt);
    const { rows } = await client.query<{ project_id: string; started_at: Date }>(
      `INSERT INTO sessions (
         id, project_id, started_at, last_seen_at, url, user_agent, user_ref
       ) VALUES ($1, $2, $3, $3, $4, $5, $6)
       ON CONFLICT (id) DO UPDATE SET
         last_seen_at = EXCLUDED.last_seen_at,
         user_ref = COALESCE(EXCLUDED.user_ref, sessions.user_ref)
       WHERE sessions.project_id = EXCLUDED.project_id
       RETURNING project_id, started_at`,
      [
        body.sessionId,
        projectId,
        startedAt.toISOString(),
        meta.url,
        meta.userAgent,
        body.userRef ?? null,
      ],
    );

    if (rows.length === 0 || !rows[0]) {
      throw new SessionProjectMismatchError();
    }
    return rows[0].started_at.getTime();
  }

  const { rows } = await client.query<{ project_id: string; started_at: Date }>(
    `UPDATE sessions
     SET last_seen_at = now(),
         user_ref = COALESCE($3, user_ref)
     WHERE id = $1 AND project_id = $2
     RETURNING project_id, started_at`,
    [body.sessionId, projectId, body.userRef ?? null],
  );

  if (rows.length === 0 || !rows[0]) {
    throw new SessionNotFoundError();
  }
  return rows[0].started_at.getTime();
}

/**
 * Gzip-encode events and insert chunk idempotently.
 * Returns whether a new row was inserted (false on retry conflict).
 */
export async function insertChunk(
  client: PoolClient,
  body: IngestRequest,
): Promise<boolean> {
  if (body.events.length === 0) {
    return false;
  }

  const { firstTs, lastTs } = eventTimestamps(body.events);
  const json = Buffer.from(JSON.stringify(body.events), "utf8");
  const compressed = gzipSync(json);

  const { rows } = await client.query<{ session_id: string }>(
    `INSERT INTO session_chunks (session_id, seq, data, event_count, first_ts, last_ts)
     VALUES ($1, $2, $3, $4, $5, $6)
     ON CONFLICT (session_id, seq) DO NOTHING
     RETURNING session_id`,
    [
      body.sessionId,
      body.seq,
      compressed,
      body.events.length,
      firstTs,
      lastTs,
    ],
  );

  if (rows.length === 0) {
    return false;
  }

  await client.query(
    `UPDATE sessions
     SET chunk_count = chunk_count + 1,
         byte_size = byte_size + $2
     WHERE id = $1`,
    [body.sessionId, compressed.byteLength],
  );

  return true;
}

/**
 * Persist captured errors with fingerprint grouping.
 * Retry-safe via (session_id, batch_seq, batch_idx) unique index — counters
 * only bump when a new error row is inserted.
 * Returns number of newly inserted error rows.
 */
export async function insertErrors(
  client: PoolClient,
  projectId: string,
  body: IngestRequest,
  startedAtMs: number,
  now = Date.now(),
): Promise<number> {
  if (body.errors.length === 0) return 0;

  let inserted = 0;

  for (let idx = 0; idx < body.errors.length; idx++) {
    const raw = body.errors[idx];
    if (!raw) continue;
    const err = normalizeCapturedError(raw, now);
    const fp = fingerprintError(err.kind, err.message, err.stack);
    const occurredAt = new Date(err.ts);
    const offsetMs = Math.max(0, err.ts - startedAtMs);
    const meta = err.meta ?? {};

    const { rows: groupRows } = await client.query<{ id: string }>(
      `INSERT INTO error_groups (
         project_id, fingerprint, type, message, first_seen, last_seen, count
       ) VALUES ($1, $2, $3, $4, $5, $5, 0)
       ON CONFLICT (project_id, fingerprint) DO UPDATE SET
         last_seen = GREATEST(error_groups.last_seen, EXCLUDED.last_seen),
         first_seen = LEAST(error_groups.first_seen, EXCLUDED.first_seen),
         message = error_groups.message
       RETURNING id`,
      [projectId, fp, err.kind, err.message, occurredAt.toISOString()],
    );

    const groupId = groupRows[0]?.id;
    if (!groupId) continue;

    const { rows: errorRows } = await client.query<{ id: string }>(
      `INSERT INTO errors (
         group_id, project_id, session_id, occurred_at, offset_ms,
         message, stack, url, meta, batch_seq, batch_idx
       ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9::jsonb, $10, $11)
       ON CONFLICT (session_id, batch_seq, batch_idx)
         WHERE session_id IS NOT NULL
       DO NOTHING
       RETURNING id`,
      [
        groupId,
        projectId,
        body.sessionId,
        occurredAt.toISOString(),
        offsetMs,
        err.message,
        err.stack ?? null,
        err.url,
        JSON.stringify(meta),
        body.seq,
        idx,
      ],
    );

    if (errorRows.length === 0) continue;

    inserted += 1;
    await client.query(
      `UPDATE error_groups SET count = count + 1 WHERE id = $1`,
      [groupId],
    );
  }

  if (inserted > 0) {
    await client.query(
      `UPDATE sessions
       SET has_error = true,
           error_count = error_count + $2
       WHERE id = $1`,
      [body.sessionId, inserted],
    );
  }

  return inserted;
}

export async function ingestBatch(
  client: PoolClient,
  projectId: string,
  body: IngestRequest,
): Promise<void> {
  const startedAtMs = await upsertSession(client, projectId, body);
  await insertChunk(client, body);
  await insertErrors(client, projectId, body, startedAtMs);
}

import { gzipSync } from "node:zlib";
import type { IngestRequest, ReplayEvent } from "@errorreplay/shared";
import type { Pool, PoolClient } from "../db.js";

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

/**
 * Upsert session row. seq === 0 requires session meta (caller ensures).
 * For seq > 0, session must already exist and belong to projectId.
 */
export async function upsertSession(
  client: PoolClient,
  projectId: string,
  body: IngestRequest,
): Promise<void> {
  if (body.seq === 0) {
    const meta = body.session;
    if (!meta) {
      throw new Error("session meta required for seq === 0");
    }

    const startedAt = new Date(meta.startedAt);
    // WHERE on DO UPDATE skips the write when the session belongs to another project
    const { rows } = await client.query<{ project_id: string }>(
      `INSERT INTO sessions (
         id, project_id, started_at, last_seen_at, url, user_agent, user_ref
       ) VALUES ($1, $2, $3, $3, $4, $5, $6)
       ON CONFLICT (id) DO UPDATE SET
         last_seen_at = EXCLUDED.last_seen_at,
         user_ref = COALESCE(EXCLUDED.user_ref, sessions.user_ref)
       WHERE sessions.project_id = EXCLUDED.project_id
       RETURNING project_id`,
      [
        body.sessionId,
        projectId,
        startedAt.toISOString(),
        meta.url,
        meta.userAgent,
        body.userRef ?? null,
      ],
    );

    if (rows.length === 0) {
      throw new SessionProjectMismatchError();
    }
    return;
  }

  // seq > 0: update only if session exists for this project (missing or other project → same error)
  const { rows } = await client.query<{ project_id: string }>(
    `UPDATE sessions
     SET last_seen_at = now(),
         user_ref = COALESCE($3, user_ref)
     WHERE id = $1 AND project_id = $2
     RETURNING project_id`,
    [body.sessionId, projectId, body.userRef ?? null],
  );

  if (rows.length === 0) {
    throw new SessionNotFoundError();
  }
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

export async function ingestBatch(
  client: PoolClient,
  projectId: string,
  body: IngestRequest,
): Promise<void> {
  await upsertSession(client, projectId, body);
  await insertChunk(client, body);
}

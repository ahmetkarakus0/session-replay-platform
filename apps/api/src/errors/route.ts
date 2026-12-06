import type { FastifyPluginAsync, FastifyReply, FastifyRequest } from "fastify";
import type {
  ErrorGroupDetail,
  ErrorGroupListItem,
  ErrorGroupListResponse,
  ErrorKind,
  ErrorOccurrenceDTO,
  SessionListItem,
} from "@errorreplay/shared";
import { z } from "zod";
import type { Pool } from "../db.js";

export interface ErrorsRouteOpts {
  pool: Pool;
  projectKey: string;
}

const groupIdSchema = z.uuid();
const limitSchema = z.coerce.number().int().min(1).max(100).default(50);

const ERROR_KINDS = new Set<ErrorKind>(["js", "promise", "console", "manual"]);

function asErrorKind(raw: string): ErrorKind {
  return ERROR_KINDS.has(raw as ErrorKind) ? (raw as ErrorKind) : "js";
}

function toIso(value: Date | string): string {
  return value instanceof Date ? value.toISOString() : new Date(value).toISOString();
}

function toNumber(value: unknown): number {
  if (typeof value === "number") return value;
  if (typeof value === "string") return Number(value);
  return Number(value);
}

function createProjectResolver(pool: Pool, projectKey: string) {
  let cachedId: string | null | undefined;

  return async function resolveProjectId(): Promise<string | null> {
    if (cachedId !== undefined) return cachedId;
    const { rows } = await pool.query<{ id: string }>(
      "SELECT id FROM projects WHERE public_key = $1",
      [projectKey],
    );
    cachedId = rows[0]?.id ?? null;
    return cachedId;
  };
}

export const errorsRoutes: FastifyPluginAsync<ErrorsRouteOpts> = async (
  app,
  opts,
) => {
  const { pool, projectKey } = opts;
  const resolveProjectId = createProjectResolver(pool, projectKey);

  app.get("/errors", async (request: FastifyRequest, reply: FastifyReply) => {
    const projectId = await resolveProjectId();
    if (!projectId) {
      return reply.code(500).send({ error: "dev_project_missing" });
    }

    const parsedLimit = limitSchema.safeParse(
      (request.query as { limit?: unknown }).limit ?? 50,
    );
    if (!parsedLimit.success) {
      return reply.code(400).send({ error: "invalid_limit" });
    }
    const limit = parsedLimit.data;

    const { rows } = await pool.query<{
      id: string;
      message: string;
      kind: string;
      count: number;
      first_seen: Date;
      last_seen: Date;
    }>(
      `SELECT id, message, type AS kind, count, first_seen, last_seen
       FROM error_groups
       WHERE project_id = $1
       ORDER BY last_seen DESC
       LIMIT $2`,
      [projectId, limit],
    );

    const groups: ErrorGroupListItem[] = rows.map((row) => ({
      id: row.id,
      message: row.message,
      kind: asErrorKind(row.kind),
      count: toNumber(row.count),
      firstSeen: toIso(row.first_seen),
      lastSeen: toIso(row.last_seen),
    }));

    const body: ErrorGroupListResponse = { groups };
    return reply.code(200).send(body);
  });

  app.get(
    "/errors/:groupId",
    async (request: FastifyRequest, reply: FastifyReply) => {
      const projectId = await resolveProjectId();
      if (!projectId) {
        return reply.code(500).send({ error: "dev_project_missing" });
      }

      const groupIdParam = (request.params as { groupId?: string }).groupId;
      const parsedId = groupIdSchema.safeParse(groupIdParam);
      if (!parsedId.success) {
        return reply.code(400).send({ error: "invalid_group_id" });
      }
      const groupId = parsedId.data;

      const groupRes = await pool.query<{
        id: string;
        message: string;
        kind: string;
        count: number;
        first_seen: Date;
        last_seen: Date;
      }>(
        `SELECT id, message, type AS kind, count, first_seen, last_seen
         FROM error_groups
         WHERE id = $1 AND project_id = $2`,
        [groupId, projectId],
      );
      const groupRow = groupRes.rows[0];
      if (!groupRow) {
        return reply.code(404).send({ error: "not_found" });
      }

      const occRes = await pool.query<{
        id: string | number;
        session_id: string | null;
        occurred_at: Date;
        offset_ms: string | number | null;
        message: string;
        stack: string | null;
        url: string | null;
      }>(
        `SELECT id, session_id, occurred_at, offset_ms, message, stack, url
         FROM errors
         WHERE group_id = $1
         ORDER BY occurred_at DESC
         LIMIT 50`,
        [groupId],
      );

      const occurrences: ErrorOccurrenceDTO[] = occRes.rows.map((row) => {
        const occ: ErrorOccurrenceDTO = {
          id: toNumber(row.id),
          sessionId: row.session_id,
          occurredAt: toIso(row.occurred_at),
          offsetMs:
            row.offset_ms === null || row.offset_ms === undefined
              ? null
              : toNumber(row.offset_ms),
          message: row.message,
        };
        if (row.stack) occ.stack = row.stack;
        if (row.url) occ.url = row.url;
        return occ;
      });

      const sessRes = await pool.query<{
        id: string;
        started_at: Date;
        url: string | null;
        user_ref: string | null;
        has_error: boolean;
        error_count: number;
      }>(
        `SELECT s.id, s.started_at, s.url, s.user_ref, s.has_error, s.error_count
         FROM sessions s
         WHERE s.id IN (
           SELECT DISTINCT e.session_id
           FROM errors e
           WHERE e.group_id = $1 AND e.session_id IS NOT NULL
         )
         ORDER BY s.started_at DESC
         LIMIT 20`,
        [groupId],
      );

      const sessions: SessionListItem[] = sessRes.rows.map((row) => {
        const item: SessionListItem = {
          id: row.id,
          startedAt: toIso(row.started_at),
          hasError: row.has_error,
          errorCount: toNumber(row.error_count),
        };
        if (row.url) item.url = row.url;
        if (row.user_ref) item.userRef = row.user_ref;
        return item;
      });

      const body: ErrorGroupDetail = {
        id: groupRow.id,
        message: groupRow.message,
        kind: asErrorKind(groupRow.kind),
        count: toNumber(groupRow.count),
        firstSeen: toIso(groupRow.first_seen),
        lastSeen: toIso(groupRow.last_seen),
        occurrences,
        sessions,
      };
      return reply.code(200).send(body);
    },
  );
};

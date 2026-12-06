import { gunzipSync } from "node:zlib";
import type { FastifyPluginAsync, FastifyReply, FastifyRequest } from "fastify";
import type { ReplayEvent, SessionEventsResponse } from "@errorreplay/shared";
import { z } from "zod";
import type { Pool } from "../db.js";
import { requireUser } from "../auth/require-user.js";

export interface SessionsRouteOpts {
  pool: Pool;
}

const sessionIdSchema = z.uuid();

export const sessionsRoutes: FastifyPluginAsync<SessionsRouteOpts> = async (
  app,
  opts,
) => {
  const { pool } = opts;
  const auth = requireUser(pool);

  app.get(
    "/sessions/:id/events",
    { preHandler: auth },
    async (request: FastifyRequest, reply: FastifyReply) => {
      const user = request.user!;
      const idParam = (request.params as { id?: string }).id;
      const parsed = sessionIdSchema.safeParse(idParam);
      if (!parsed.success) {
        return reply.code(400).send({ error: "invalid_session_id" });
      }
      const sessionId = parsed.data;

      const owned = await pool.query<{ "?column?": number }>(
        `SELECT 1
         FROM sessions s
         JOIN projects p ON p.id = s.project_id
         WHERE s.id = $1 AND p.owner_id = $2`,
        [sessionId, user.id],
      );
      if (owned.rowCount === 0) {
        return reply.code(404).send({ error: "not_found" });
      }

      const chunks = await pool.query<{ data: Buffer }>(
        "SELECT data FROM session_chunks WHERE session_id = $1 ORDER BY seq ASC",
        [sessionId],
      );

      const events: ReplayEvent[] = [];
      for (const row of chunks.rows) {
        const raw = gunzipSync(row.data).toString("utf8");
        const parsedChunk: unknown = JSON.parse(raw);
        if (!Array.isArray(parsedChunk)) {
          return reply.code(500).send({ error: "corrupt_chunk" });
        }
        for (const ev of parsedChunk) {
          events.push(ev as ReplayEvent);
        }
      }

      const body: SessionEventsResponse = { events };
      return reply.code(200).send(body);
    },
  );
};

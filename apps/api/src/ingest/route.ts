import type { FastifyPluginAsync, FastifyReply, FastifyRequest } from "fastify";
import type { IngestErrorCode, IngestResponse } from "@errorreplay/shared";
import { PROTOCOL_VERSION } from "@errorreplay/shared";
import type { Pool } from "../db.js";
import { withTransaction } from "../db.js";
import { ingestRequestSchema } from "./schema.js";
import {
  findProjectByKey,
  ingestBatch,
  SessionNotFoundError,
  SessionProjectMismatchError,
} from "./store.js";

export interface IngestRouteOpts {
  pool: Pool;
  /** Reject public keys with `pk_dev_` prefix (production). */
  rejectDevKeys?: boolean;
}

function fail(
  reply: FastifyReply,
  status: number,
  code: IngestErrorCode,
  corsOrigin?: string,
): FastifyReply {
  if (corsOrigin) {
    setCors(reply, corsOrigin);
  }
  const body: IngestResponse = { ok: false, code };
  return reply.code(status).send(body);
}

function setCors(reply: FastifyReply, origin: string): void {
  reply.header("Access-Control-Allow-Origin", origin);
  reply.header("Vary", "Origin");
}

function originAllowed(allowed: string[], origin: string | undefined): origin is string {
  return typeof origin === "string" && origin.length > 0 && allowed.includes(origin);
}

export const ingestRoutes: FastifyPluginAsync<IngestRouteOpts> = async (app, opts) => {
  const { pool, rejectDevKeys = false } = opts;

  app.options("/ingest", async (request, reply) => {
    const origin = request.headers.origin;
    if (typeof origin === "string" && origin.length > 0) {
      setCors(reply, origin);
      reply.header("Access-Control-Allow-Methods", "POST, OPTIONS");
      reply.header("Access-Control-Allow-Headers", "Content-Type");
    }
    return reply.code(204).send();
  });

  app.post("/ingest", async (request, reply) => {
    return handleIngest(request, reply, pool, rejectDevKeys);
  });
};

async function handleIngest(
  request: FastifyRequest,
  reply: FastifyReply,
  pool: Pool,
  rejectDevKeys: boolean,
): Promise<FastifyReply> {
  const rawBody = request.body;

  let parsedJson: unknown;
  try {
    if (typeof rawBody === "string") {
      parsedJson = JSON.parse(rawBody);
    } else if (rawBody !== undefined && rawBody !== null) {
      // JSON content-type fallback
      parsedJson = rawBody;
    } else {
      return fail(reply, 400, "bad_request");
    }
  } catch {
    return fail(reply, 400, "bad_request");
  }

  if (
    typeof parsedJson === "object" &&
    parsedJson !== null &&
    "v" in parsedJson &&
    (parsedJson as { v: unknown }).v !== PROTOCOL_VERSION
  ) {
    return fail(reply, 400, "unsupported_version");
  }

  const validated = ingestRequestSchema.safeParse(parsedJson);
  if (!validated.success) {
    return fail(reply, 400, "bad_request");
  }
  const body = validated.data;

  if (rejectDevKeys && body.publicKey.startsWith("pk_dev_")) {
    return fail(reply, 401, "unknown_key");
  }

  const project = await findProjectByKey(pool, body.publicKey);
  if (!project) {
    return fail(reply, 401, "unknown_key");
  }

  const origin = request.headers.origin;
  if (!originAllowed(project.allowed_origins, origin)) {
    return fail(reply, 403, "origin_not_allowed");
  }
  setCors(reply, origin);

  try {
    await withTransaction(pool, (client) => ingestBatch(client, project.id, body));
  } catch (err) {
    if (
      err instanceof SessionNotFoundError ||
      err instanceof SessionProjectMismatchError
    ) {
      return fail(reply, 400, "bad_request", origin);
    }
    throw err;
  }

  const ok: IngestResponse = { ok: true };
  return reply.code(200).send(ok);
}

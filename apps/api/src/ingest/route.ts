import type { FastifyPluginAsync, FastifyReply, FastifyRequest } from "fastify";
import type { IngestErrorCode, IngestResponse } from "@errorreplay/shared";
import { PROTOCOL_VERSION } from "@errorreplay/shared";
import type { Pool } from "../db.js";
import { withTransaction } from "../db.js";
import { FixedWindowLimiter } from "../rate-limit/limiter.js";
import { projectCache } from "./project-cache.js";
import {
  createIngestRequestSchema,
  DEFAULT_MAX_CHUNKS_PER_SESSION,
} from "./schema.js";
import {
  ingestBatch,
  QuotaExceededError,
  SessionNotFoundError,
  SessionProjectMismatchError,
} from "./store.js";

const RATE_WINDOW_MS = 60_000;

export interface IngestRouteOpts {
  pool: Pool;
  /** Reject public keys with `pk_dev_` prefix (production). */
  rejectDevKeys?: boolean;
  ingestRatePerIp?: number;
  ingestRatePerKey?: number;
  maxChunksPerSession?: number;
  maxBytesPerSession?: number;
  /** Injectable limiters (tests). */
  ipLimiter?: FixedWindowLimiter;
  keyLimiter?: FixedWindowLimiter;
}

function fail(
  reply: FastifyReply,
  status: number,
  code: IngestErrorCode,
  corsOrigin?: string,
  extraHeaders?: Record<string, string>,
): FastifyReply {
  if (corsOrigin) {
    setCors(reply, corsOrigin);
  }
  if (extraHeaders) {
    for (const [k, v] of Object.entries(extraHeaders)) {
      reply.header(k, v);
    }
  }
  const body: IngestResponse = { ok: false, code };
  return reply.code(status).send(body);
}

function setCors(reply: FastifyReply, origin: string): void {
  reply.header("Access-Control-Allow-Origin", origin);
  reply.header("Vary", "Origin");
}

function originAllowed(
  allowed: string[],
  origin: string | undefined,
): origin is string {
  return (
    typeof origin === "string" &&
    origin.length > 0 &&
    allowed.includes(origin)
  );
}

export const ingestRoutes: FastifyPluginAsync<IngestRouteOpts> = async (
  app,
  opts,
) => {
  const {
    pool,
    rejectDevKeys = false,
    ingestRatePerIp = 120,
    ingestRatePerKey = 1200,
    maxChunksPerSession = DEFAULT_MAX_CHUNKS_PER_SESSION,
    maxBytesPerSession = 50 * 1024 * 1024,
  } = opts;

  const ipLimiter =
    opts.ipLimiter ??
    new FixedWindowLimiter({
      windowMs: RATE_WINDOW_MS,
      maxHits: ingestRatePerIp,
    });
  const keyLimiter =
    opts.keyLimiter ??
    new FixedWindowLimiter({
      windowMs: RATE_WINDOW_MS,
      maxHits: ingestRatePerKey,
    });

  const schema = createIngestRequestSchema(maxChunksPerSession);
  const quotas = {
    maxChunks: maxChunksPerSession,
    maxBytes: maxBytesPerSession,
  };

  app.addHook("onRequest", async (request, reply) => {
    if (request.method !== "POST" || request.url.split("?")[0] !== "/ingest") {
      return;
    }
    const ip = request.ip || "unknown";
    const result = ipLimiter.hit(`ip:${ip}`);
    if (!result.allowed) {
      // No CORS yet — body not parsed; SDK treats network-ish 429 as retry.
      reply.header("Retry-After", String(result.retryAfterSec));
      const body: IngestResponse = { ok: false, code: "rate_limited" };
      return reply.code(429).send(body);
    }
  });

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
    return handleIngest(request, reply, {
      pool,
      rejectDevKeys,
      schema,
      quotas,
      keyLimiter,
    });
  });
};

interface HandleOpts {
  pool: Pool;
  rejectDevKeys: boolean;
  schema: ReturnType<typeof createIngestRequestSchema>;
  quotas: { maxChunks: number; maxBytes: number };
  keyLimiter: FixedWindowLimiter;
}

async function handleIngest(
  request: FastifyRequest,
  reply: FastifyReply,
  opts: HandleOpts,
): Promise<FastifyReply> {
  const { pool, rejectDevKeys, schema, quotas, keyLimiter } = opts;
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

  const validated = schema.safeParse(parsedJson);
  if (!validated.success) {
    return fail(reply, 400, "bad_request");
  }
  const body = validated.data;

  if (rejectDevKeys && body.publicKey.startsWith("pk_dev_")) {
    return fail(reply, 401, "unknown_key");
  }

  const project = await projectCache.get(pool, body.publicKey);
  if (!project) {
    return fail(reply, 401, "unknown_key");
  }

  const origin = request.headers.origin;
  if (!originAllowed(project.allowed_origins, origin)) {
    return fail(reply, 403, "origin_not_allowed");
  }
  setCors(reply, origin);

  const keyResult = keyLimiter.hit(`key:${body.publicKey}`);
  if (!keyResult.allowed) {
    return fail(reply, 429, "rate_limited", origin, {
      "Retry-After": String(keyResult.retryAfterSec),
    });
  }

  try {
    await withTransaction(pool, (client) =>
      ingestBatch(client, project.id, body, quotas),
    );
  } catch (err) {
    if (err instanceof QuotaExceededError) {
      return fail(reply, 403, "quota_exceeded", origin);
    }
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

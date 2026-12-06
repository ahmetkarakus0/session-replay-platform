import { pathToFileURL } from "node:url";
import cookie from "@fastify/cookie";
import Fastify from "fastify";
import type { FastifyInstance } from "fastify";
import { LIMITS } from "@errorreplay/shared";
import type { IngestResponse } from "@errorreplay/shared";
import { authRoutes } from "./auth/route.js";
import { loadConfig } from "./config.js";
import { createPool, type Pool } from "./db.js";
import { errorsRoutes } from "./errors/route.js";
import { ingestRoutes } from "./ingest/route.js";
import { projectsRoutes } from "./projects/route.js";
import { sdkRoutes } from "./sdk/route.js";
import { sessionsRoutes } from "./sessions/route.js";

export interface BuildAppOpts {
  pool: Pool;
  logger?: boolean;
  webOrigin?: string | undefined;
  cookieSecure?: boolean;
  sdkDistPath?: string;
  rejectDevKeys?: boolean;
  trustProxy?: boolean | number;
  ingestRatePerIp?: number;
  ingestRatePerKey?: number;
  maxChunksPerSession?: number;
  maxBytesPerSession?: number;
  maxGunzipBytes?: number;
}

export async function buildApp(opts: BuildAppOpts): Promise<FastifyInstance> {
  // Fastify accepts a hop-count number at runtime; typings omit it in some versions.
  const trustProxy = (opts.trustProxy ?? false) as boolean | string;
  const app = Fastify({
    logger: opts.logger ?? true,
    bodyLimit: LIMITS.MAX_BODY_BYTES,
    trustProxy,
  });

  await app.register(cookie);

  app.addContentTypeParser(
    "text/plain",
    { parseAs: "string" },
    (_req, body, done) => {
      done(null, body);
    },
  );

  app.setErrorHandler((err, request, reply) => {
    const code =
      err && typeof err === "object" && "code" in err
        ? String((err as { code: unknown }).code)
        : undefined;

    if (code === "FST_ERR_CTP_BODY_TOO_LARGE") {
      const body: IngestResponse = { ok: false, code: "payload_too_large" };
      // Best-effort CORS echo when Origin is present (413 before route CORS).
      const origin = request.headers.origin;
      if (typeof origin === "string" && origin.length > 0) {
        reply.header("Access-Control-Allow-Origin", origin);
        reply.header("Vary", "Origin");
      }
      return reply.code(413).send(body);
    }

    const statusCode =
      err && typeof err === "object" && "statusCode" in err
        ? Number((err as { statusCode: unknown }).statusCode)
        : undefined;

    if (
      typeof statusCode === "number" &&
      statusCode >= 400 &&
      statusCode < 500
    ) {
      const body: IngestResponse = { ok: false, code: "bad_request" };
      return reply.code(statusCode).send(body);
    }

    app.log.error(err);
    if (!reply.sent) {
      return reply.code(500).send({ ok: false });
    }
  });

  app.get("/", async () => ({ message: "ok" }));

  const cookieSecure = opts.cookieSecure ?? false;
  const webOrigin = opts.webOrigin;

  await app.register(authRoutes, {
    pool: opts.pool,
    webOrigin,
    cookieSecure,
  });
  await app.register(projectsRoutes, { pool: opts.pool, webOrigin });
  await app.register(errorsRoutes, { pool: opts.pool });
  await app.register(sessionsRoutes, {
    pool: opts.pool,
    ...(opts.maxGunzipBytes !== undefined
      ? { maxGunzipBytes: opts.maxGunzipBytes }
      : {}),
  });
  await app.register(ingestRoutes, {
    pool: opts.pool,
    rejectDevKeys: opts.rejectDevKeys ?? false,
    ...(opts.ingestRatePerIp !== undefined
      ? { ingestRatePerIp: opts.ingestRatePerIp }
      : {}),
    ...(opts.ingestRatePerKey !== undefined
      ? { ingestRatePerKey: opts.ingestRatePerKey }
      : {}),
    ...(opts.maxChunksPerSession !== undefined
      ? { maxChunksPerSession: opts.maxChunksPerSession }
      : {}),
    ...(opts.maxBytesPerSession !== undefined
      ? { maxBytesPerSession: opts.maxBytesPerSession }
      : {}),
  });
  if (opts.sdkDistPath) {
    await app.register(sdkRoutes, { sdkDistPath: opts.sdkDistPath });
  }

  return app;
}

async function main(): Promise<void> {
  const config = loadConfig();
  const pool = createPool(config.databaseUrl);
  const app = await buildApp({
    pool,
    webOrigin: config.webOrigin,
    cookieSecure: config.cookieSecure,
    sdkDistPath: config.sdkDistPath,
    rejectDevKeys: config.rejectDevKeys,
    trustProxy: config.trustProxy,
    ingestRatePerIp: config.ingestRatePerIp,
    ingestRatePerKey: config.ingestRatePerKey,
    maxChunksPerSession: config.maxChunksPerSession,
    maxBytesPerSession: config.maxBytesPerSession,
  });

  try {
    const address = await app.listen({ port: config.port, host: "0.0.0.0" });
    app.log.info(`Server listening on ${address}`);
  } catch (err) {
    app.log.error(err);
    await pool.end();
    process.exit(1);
  }
}

const entry = process.argv[1];
if (entry && import.meta.url === pathToFileURL(entry).href) {
  void main();
}

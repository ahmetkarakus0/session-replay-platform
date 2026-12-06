import { pathToFileURL } from "node:url";
import Fastify from "fastify";
import type { FastifyInstance } from "fastify";
import { LIMITS } from "@errorreplay/shared";
import type { IngestResponse } from "@errorreplay/shared";
import { loadConfig } from "./config.js";
import { createPool, type Pool } from "./db.js";
import { errorsRoutes } from "./errors/route.js";
import { ingestRoutes } from "./ingest/route.js";
import { sessionsRoutes } from "./sessions/route.js";

export interface BuildAppOpts {
  pool: Pool;
  logger?: boolean;
  /** When true, register temporary unauthenticated read routes. */
  devReadApi?: boolean;
  /** Temporary project scope for dashboard reads. */
  devProjectKey?: string;
}

export async function buildApp(opts: BuildAppOpts): Promise<FastifyInstance> {
  const app = Fastify({
    logger: opts.logger ?? true,
    bodyLimit: LIMITS.MAX_BODY_BYTES,
  });

  app.addContentTypeParser(
    "text/plain",
    { parseAs: "string" },
    (_req, body, done) => {
      done(null, body);
    },
  );

  app.setErrorHandler((err, _request, reply) => {
    const code =
      err && typeof err === "object" && "code" in err
        ? String((err as { code: unknown }).code)
        : undefined;

    if (code === "FST_ERR_CTP_BODY_TOO_LARGE") {
      const body: IngestResponse = { ok: false, code: "payload_too_large" };
      return reply.code(413).send(body);
    }

    app.log.error(err);
    if (!reply.sent) {
      return reply.code(500).send({ ok: false });
    }
  });

  app.get("/", async () => ({ message: "ok" }));

  await app.register(ingestRoutes, { pool: opts.pool });

  if (opts.devReadApi) {
    await app.register(sessionsRoutes, { pool: opts.pool });
    await app.register(errorsRoutes, {
      pool: opts.pool,
      projectKey: opts.devProjectKey ?? "pk_dev_local_0000000000000000",
    });
  }

  return app;
}

async function main(): Promise<void> {
  const config = loadConfig();
  const pool = createPool(config.databaseUrl);
  const app = await buildApp({
    pool,
    devReadApi: config.devReadApi,
    devProjectKey: config.devProjectKey,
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

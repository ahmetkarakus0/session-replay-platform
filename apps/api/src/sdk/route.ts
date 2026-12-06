import { readFile } from "node:fs/promises";
import type { FastifyPluginAsync } from "fastify";

export interface SdkRouteOpts {
  sdkDistPath: string;
}

export const sdkRoutes: FastifyPluginAsync<SdkRouteOpts> = async (app, opts) => {
  const { sdkDistPath } = opts;

  app.get("/sdk.js", async (_request, reply) => {
    try {
      const body = await readFile(sdkDistPath);
      return reply
        .code(200)
        .header("Content-Type", "application/javascript; charset=utf-8")
        .header("Cache-Control", "public, max-age=60")
        .send(body);
    } catch {
      return reply.code(404).send({ error: "sdk_not_built" });
    }
  });
};

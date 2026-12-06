import type { FastifyReply, FastifyRequest } from "fastify";

/**
 * Mutation CSRF: require JSON Content-Type; if Origin is present it must
 * match WEB_ORIGIN. Server-side fetch without Origin still passes.
 */
export function assertJsonMutation(
  request: FastifyRequest,
  reply: FastifyReply,
  webOrigin: string | undefined,
): boolean {
  const ct = request.headers["content-type"];
  if (typeof ct !== "string" || !ct.toLowerCase().includes("application/json")) {
    void reply.code(415).send({ error: "invalid_input" });
    return false;
  }

  const origin = request.headers.origin;
  if (typeof origin === "string" && origin.length > 0) {
    if (!webOrigin || origin !== webOrigin) {
      void reply.code(403).send({ error: "invalid_input" });
      return false;
    }
  }

  return true;
}

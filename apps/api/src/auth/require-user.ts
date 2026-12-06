import type {
  FastifyReply,
  FastifyRequest,
  preHandlerHookHandler,
} from "fastify";
import type { Me } from "@errorreplay/shared";
import type { Pool } from "../db.js";
import { findUserBySession, SESSION_COOKIE } from "./session.js";

declare module "fastify" {
  interface FastifyRequest {
    user?: Me;
  }
}

export function requireUser(pool: Pool): preHandlerHookHandler {
  return async function requireUserHandler(
    request: FastifyRequest,
    reply: FastifyReply,
  ) {
    const token = request.cookies[SESSION_COOKIE];
    if (!token) {
      return reply.code(401).send({ error: "unauthorized" });
    }
    const user = await findUserBySession(pool, token);
    if (!user) {
      return reply.code(401).send({ error: "unauthorized" });
    }
    request.user = user;
  };
}

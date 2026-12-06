import type { FastifyPluginAsync, FastifyReply, FastifyRequest } from "fastify";
import type {
  AuthErrorCode,
  LoginRequest,
  Me,
  RegisterRequest,
} from "@errorreplay/shared";
import { z } from "zod";
import type { Pool } from "../db.js";
import { assertJsonMutation } from "./csrf.js";
import {
  DUMMY_PASSWORD_HASH,
  hashPassword,
  verifyPassword,
} from "./password.js";
import { requireUser } from "./require-user.js";
import {
  createSession,
  deleteSession,
  SESSION_COOKIE,
  SESSION_MAX_AGE_SEC,
} from "./session.js";
import {
  clearFailures,
  isThrottled,
  recordFailure,
  throttleKey,
} from "./throttle.js";

export interface AuthRouteOpts {
  pool: Pool;
  webOrigin?: string | undefined;
  cookieSecure: boolean;
}

const emailSchema = z
  .string()
  .trim()
  .toLowerCase()
  .min(3)
  .max(254)
  .regex(/^[^\s@]+@[^\s@]+\.[^\s@]+$/);

const passwordSchema = z.string().min(8).max(128);

const credentialsSchema = z.object({
  email: emailSchema,
  password: passwordSchema,
}) satisfies z.ZodType<RegisterRequest & LoginRequest>;

function authError(
  reply: FastifyReply,
  status: number,
  error: AuthErrorCode,
): FastifyReply {
  return reply.code(status).send({ error });
}

function setSessionCookie(
  reply: FastifyReply,
  token: string,
  secure: boolean,
): void {
  reply.setCookie(SESSION_COOKIE, token, {
    path: "/",
    httpOnly: true,
    sameSite: "lax",
    secure,
    maxAge: SESSION_MAX_AGE_SEC,
  });
}

function clearSessionCookie(reply: FastifyReply, secure: boolean): void {
  reply.clearCookie(SESSION_COOKIE, {
    path: "/",
    httpOnly: true,
    sameSite: "lax",
    secure,
  });
}

function clientIp(request: FastifyRequest): string {
  return request.ip || "unknown";
}

export const authRoutes: FastifyPluginAsync<AuthRouteOpts> = async (
  app,
  opts,
) => {
  const { pool, webOrigin, cookieSecure } = opts;

  app.post("/auth/register", async (request, reply) => {
    if (!assertJsonMutation(request, reply, webOrigin)) return;

    const parsed = credentialsSchema.safeParse(request.body);
    if (!parsed.success) {
      return authError(reply, 400, "invalid_input");
    }
    const { email, password } = parsed.data;

    const passwordHash = await hashPassword(password);
    try {
      const { rows } = await pool.query<{ id: string; email: string }>(
        `INSERT INTO users (email, password_hash)
         VALUES ($1, $2)
         RETURNING id, email::text AS email`,
        [email, passwordHash],
      );
      const user = rows[0];
      if (!user) {
        return reply.code(500).send({ error: "internal" });
      }

      const { token } = await createSession(pool, user.id);
      setSessionCookie(reply, token, cookieSecure);
      const me: Me = { id: user.id, email: user.email };
      return reply.code(201).send(me);
    } catch (err) {
      if (
        err &&
        typeof err === "object" &&
        "code" in err &&
        (err as { code: string }).code === "23505"
      ) {
        return authError(reply, 409, "email_taken");
      }
      throw err;
    }
  });

  app.post("/auth/login", async (request, reply) => {
    if (!assertJsonMutation(request, reply, webOrigin)) return;

    const parsed = credentialsSchema.safeParse(request.body);
    if (!parsed.success) {
      return authError(reply, 400, "invalid_input");
    }
    const { email, password } = parsed.data;
    const key = throttleKey(clientIp(request), email);

    if (isThrottled(key)) {
      return authError(reply, 429, "too_many_attempts");
    }

    const { rows } = await pool.query<{
      id: string;
      email: string;
      password_hash: string;
    }>(
      `SELECT id, email::text AS email, password_hash
       FROM users WHERE email = $1`,
      [email],
    );
    const user = rows[0];
    const hashToCheck = user?.password_hash ?? DUMMY_PASSWORD_HASH;
    const ok = await verifyPassword(hashToCheck, password);

    if (!user || !ok) {
      recordFailure(key);
      return authError(reply, 401, "invalid_credentials");
    }

    clearFailures(key);
    const { token } = await createSession(pool, user.id);
    setSessionCookie(reply, token, cookieSecure);
    const me: Me = { id: user.id, email: user.email };
    return reply.code(200).send(me);
  });

  app.post("/auth/logout", async (request, reply) => {
    const token = request.cookies[SESSION_COOKIE];
    if (token) {
      await deleteSession(pool, token);
    }
    clearSessionCookie(reply, cookieSecure);
    return reply.code(204).send();
  });

  app.get(
    "/auth/me",
    { preHandler: requireUser(pool) },
    async (request, reply) => {
      const me = request.user;
      if (!me) {
        return authError(reply, 401, "unauthorized");
      }
      return reply.code(200).send(me);
    },
  );
};

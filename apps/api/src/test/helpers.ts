import type { LightMyRequestResponse } from "fastify";
import type { Pool, QueryResult } from "pg";
import { buildApp } from "../index.js";
import { hashSessionToken, SESSION_COOKIE } from "../auth/session.js";

export const USER_ID = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
export const USER_EMAIL = "owner@example.com";
export const SESSION_TOKEN = "test-session-token-aaaaaaaaaaaaaaaa";
export const SESSION_TOKEN_HASH = hashSessionToken(SESSION_TOKEN);

export type Handler = (
  sql: string,
  params?: unknown[],
) => Promise<QueryResult>;

export function makePool(handler: Handler): Pool {
  const pool = {
    async query(sql: string, params?: unknown[]) {
      return handler(sql, params);
    },
    async connect() {
      return {
        query: (sql: string, params?: unknown[]) => handler(sql, params),
        release() {},
      };
    },
  };
  return pool as unknown as Pool;
}

export function emptyResult(): QueryResult {
  return { rows: [], rowCount: 0, command: "SELECT", oid: 0, fields: [] };
}

export function rowsResult<T extends Record<string, unknown>>(
  rows: T[],
): QueryResult {
  return {
    rows,
    rowCount: rows.length,
    command: "SELECT",
    oid: 0,
    fields: [],
  };
}

/** Satisfy requireUser: auth_sessions JOIN users for SESSION_TOKEN. */
export function authSessionResult(
  expiresAt = new Date(Date.now() + 86_400_000),
): QueryResult {
  return rowsResult([
    { id: USER_ID, email: USER_EMAIL, expires_at: expiresAt },
  ]);
}

export function isAuthSessionQuery(sql: string): boolean {
  return (
    sql.includes("FROM auth_sessions") && sql.includes("JOIN users")
  );
}

export async function injectAuthed(
  pool: Pool,
  opts: {
    method?: "GET" | "POST" | "PATCH" | "DELETE";
    url: string;
    payload?: string | object;
    headers?: Record<string, string>;
    cookie?: string | null;
  },
): Promise<LightMyRequestResponse> {
  const app = await buildApp({ pool, logger: false });
  try {
    const headers: Record<string, string> = { ...(opts.headers ?? {}) };
    if (opts.cookie !== null) {
      const cookie =
        opts.cookie === undefined
          ? `${SESSION_COOKIE}=${SESSION_TOKEN}`
          : opts.cookie;
      if (cookie) headers.cookie = cookie;
    }
    if (opts.payload !== undefined && !headers["content-type"]) {
      headers["content-type"] = "application/json";
    }
    const injectOpts =
      opts.payload === undefined
        ? { method: opts.method ?? "GET", url: opts.url, headers }
        : {
            method: opts.method ?? "GET",
            url: opts.url,
            headers,
            payload: opts.payload,
          };
    return (await app.inject(injectOpts)) as LightMyRequestResponse;
  } finally {
    await app.close();
  }
}

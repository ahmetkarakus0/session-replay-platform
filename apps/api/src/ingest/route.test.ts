import assert from "node:assert/strict";
import { beforeEach, describe, it } from "node:test";
import { LIMITS, PROTOCOL_VERSION } from "@errorreplay/shared";
import type { Pool, QueryResult } from "pg";
import { buildApp } from "../index.js";
import { projectCache } from "./project-cache.js";

const PROJECT_ID = "11111111-1111-1111-1111-111111111111";
const SESSION_ID = "550e8400-e29b-41d4-a716-446655440000";
const PUBLIC_KEY = "pk_dev_local_0000000000000000";
const ALLOWED_ORIGIN = "http://localhost:5173";

type Handler = (sql: string, params?: unknown[]) => Promise<QueryResult>;

function makePool(handler: Handler): Pool {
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

function validPayload(over: Record<string, unknown> = {}) {
  return {
    v: PROTOCOL_VERSION,
    publicKey: PUBLIC_KEY,
    sessionId: SESSION_ID,
    seq: 0,
    session: {
      startedAt: 1_700_000_000_000,
      url: "http://localhost:5173/",
      userAgent: "test",
    },
    events: [{ type: 2, timestamp: 1_700_000_000_100, data: {} }],
    errors: [],
    ...over,
  };
}

function defaultHandler(sql: string): Promise<QueryResult> {
  if (sql.includes("FROM projects")) {
    return Promise.resolve({
      rows: [{ id: PROJECT_ID, allowed_origins: [ALLOWED_ORIGIN] }],
      rowCount: 1,
      command: "SELECT",
      oid: 0,
      fields: [],
    });
  }
  if (sql.includes("BEGIN") || sql.includes("COMMIT") || sql.includes("ROLLBACK")) {
    return Promise.resolve({ rows: [], rowCount: 0, command: "BEGIN", oid: 0, fields: [] });
  }
  if (sql.includes("SELECT chunk_count, byte_size")) {
    return Promise.resolve({
      rows: [{ chunk_count: 0, byte_size: 0 }],
      rowCount: 1,
      command: "SELECT",
      oid: 0,
      fields: [],
    });
  }
  if (sql.includes("FROM session_chunks WHERE session_id") && sql.includes("AND seq")) {
    return Promise.resolve({
      rows: [],
      rowCount: 0,
      command: "SELECT",
      oid: 0,
      fields: [],
    });
  }
  if (sql.includes("INSERT INTO sessions") || sql.includes("RETURNING project_id, started_at")) {
    return Promise.resolve({
      rows: [
        {
          project_id: PROJECT_ID,
          started_at: new Date(1_700_000_000_000),
        },
      ],
      rowCount: 1,
      command: "INSERT",
      oid: 0,
      fields: [],
    });
  }
  if (sql.includes("INSERT INTO session_chunks")) {
    return Promise.resolve({
      rows: [{ session_id: SESSION_ID }],
      rowCount: 1,
      command: "INSERT",
      oid: 0,
      fields: [],
    });
  }
  if (sql.includes("INSERT INTO error_groups")) {
    return Promise.resolve({
      rows: [{ id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa" }],
      rowCount: 1,
      command: "INSERT",
      oid: 0,
      fields: [],
    });
  }
  if (sql.includes("INSERT INTO errors")) {
    return Promise.resolve({
      rows: [{ id: "1" }],
      rowCount: 1,
      command: "INSERT",
      oid: 0,
      fields: [],
    });
  }
  if (
    sql.includes("chunk_count") ||
    sql.includes("has_error") ||
    sql.includes("error_groups SET count")
  ) {
    return Promise.resolve({ rows: [], rowCount: 1, command: "UPDATE", oid: 0, fields: [] });
  }
  return Promise.resolve({ rows: [], rowCount: 0, command: "", oid: 0, fields: [] });
}

async function post(
  pool: Pool,
  body: unknown,
  headers: Record<string, string> = {},
  opts: { rejectDevKeys?: boolean } = {},
) {
  const app = await buildApp({
    pool,
    logger: false,
    rejectDevKeys: opts.rejectDevKeys ?? false,
  });
  try {
    const payload =
      typeof body === "string" ? body : JSON.stringify(body);
    return await app.inject({
      method: "POST",
      url: "/ingest",
      headers: {
        "content-type": "text/plain",
        ...headers,
      },
      payload,
    });
  } finally {
    await app.close();
  }
}

describe("POST /ingest", () => {
  beforeEach(() => {
    projectCache.clear();
  });

  it("returns 200 for a valid chunk", async () => {
    const res = await post(makePool(defaultHandler), validPayload(), {
      origin: ALLOWED_ORIGIN,
    });
    assert.equal(res.statusCode, 200);
    assert.deepEqual(res.json(), { ok: true });
    assert.equal(res.headers["access-control-allow-origin"], ALLOWED_ORIGIN);
  });

  it("returns 401 for unknown key", async () => {
    const pool = makePool(async (sql) => {
      if (sql.includes("FROM projects")) {
        return { rows: [], rowCount: 0, command: "SELECT", oid: 0, fields: [] };
      }
      return defaultHandler(sql);
    });
    const res = await post(pool, validPayload(), { origin: ALLOWED_ORIGIN });
    assert.equal(res.statusCode, 401);
    assert.deepEqual(res.json(), { ok: false, code: "unknown_key" });
  });

  it("rejects pk_dev_ keys when rejectDevKeys is on", async () => {
    const res = await post(
      makePool(defaultHandler),
      validPayload(),
      { origin: ALLOWED_ORIGIN },
      { rejectDevKeys: true },
    );
    assert.equal(res.statusCode, 401);
    assert.deepEqual(res.json(), { ok: false, code: "unknown_key" });
  });

  it("returns 403 when Origin is missing", async () => {
    const res = await post(makePool(defaultHandler), validPayload());
    assert.equal(res.statusCode, 403);
    assert.deepEqual(res.json(), { ok: false, code: "origin_not_allowed" });
    assert.equal(res.headers["access-control-allow-origin"], undefined);
  });

  it("returns 403 for disallowed Origin", async () => {
    const res = await post(makePool(defaultHandler), validPayload(), {
      origin: "http://evil.example",
    });
    assert.equal(res.statusCode, 403);
    assert.deepEqual(res.json(), { ok: false, code: "origin_not_allowed" });
  });

  it("returns 400 unsupported_version for v: 2", async () => {
    const res = await post(
      makePool(defaultHandler),
      validPayload({ v: 2 }),
      { origin: ALLOWED_ORIGIN },
    );
    assert.equal(res.statusCode, 400);
    assert.deepEqual(res.json(), { ok: false, code: "unsupported_version" });
  });

  it("returns 400 when seq > 0 and session is missing", async () => {
    const pool = makePool(async (sql) => {
      if (sql.includes("UPDATE sessions")) {
        return { rows: [], rowCount: 0, command: "UPDATE", oid: 0, fields: [] };
      }
      return defaultHandler(sql);
    });
    const { session: _, ...rest } = validPayload({ seq: 1 });
    const res = await post(pool, rest, { origin: ALLOWED_ORIGIN });
    assert.equal(res.statusCode, 400);
    assert.deepEqual(res.json(), { ok: false, code: "bad_request" });
  });

  it("returns 400 when session belongs to another project", async () => {
    const pool = makePool(async (sql) => {
      if (sql.includes("INSERT INTO sessions")) {
        return { rows: [], rowCount: 0, command: "INSERT", oid: 0, fields: [] };
      }
      return defaultHandler(sql);
    });
    const res = await post(pool, validPayload(), { origin: ALLOWED_ORIGIN });
    assert.equal(res.statusCode, 400);
    assert.deepEqual(res.json(), { ok: false, code: "bad_request" });
  });

  it("returns 413 for oversized body", async () => {
    const huge = "x".repeat(LIMITS.MAX_BODY_BYTES + 10);
    const res = await post(makePool(defaultHandler), huge, {
      origin: ALLOWED_ORIGIN,
    });
    assert.equal(res.statusCode, 413);
    assert.deepEqual(res.json(), { ok: false, code: "payload_too_large" });
  });

  it("returns 400 for huge event timestamp", async () => {
    const res = await post(
      makePool(defaultHandler),
      validPayload({
        events: [{ type: 2, timestamp: 1e20, data: {} }],
      }),
      { origin: ALLOWED_ORIGIN },
    );
    assert.equal(res.statusCode, 400);
    assert.deepEqual(res.json(), { ok: false, code: "bad_request" });
  });

  it("returns 429 when key rate limit is exceeded", async () => {
    const pool = makePool(defaultHandler);
    const app = await buildApp({
      pool,
      logger: false,
      ingestRatePerIp: 10_000,
      ingestRatePerKey: 2,
    });
    try {
      const payload = JSON.stringify(validPayload());
      const headers = {
        "content-type": "text/plain",
        origin: ALLOWED_ORIGIN,
      };
      const r1 = await app.inject({
        method: "POST",
        url: "/ingest",
        headers,
        payload,
      });
      const r2 = await app.inject({
        method: "POST",
        url: "/ingest",
        headers,
        payload,
      });
      const r3 = await app.inject({
        method: "POST",
        url: "/ingest",
        headers,
        payload,
      });
      assert.equal(r1.statusCode, 200);
      assert.equal(r2.statusCode, 200);
      assert.equal(r3.statusCode, 429);
      assert.deepEqual(r3.json(), { ok: false, code: "rate_limited" });
      assert.ok(r3.headers["retry-after"]);
      assert.equal(r3.headers["access-control-allow-origin"], ALLOWED_ORIGIN);
    } finally {
      await app.close();
    }
  });

  it("returns 403 quota_exceeded when session is over chunk limit", async () => {
    const pool = makePool(async (sql) => {
      if (sql.includes("SELECT chunk_count, byte_size")) {
        return {
          rows: [{ chunk_count: 3, byte_size: 100 }],
          rowCount: 1,
          command: "SELECT",
          oid: 0,
          fields: [],
        };
      }
      if (sql.includes("FROM session_chunks WHERE session_id") && sql.includes("AND seq")) {
        return { rows: [], rowCount: 0, command: "SELECT", oid: 0, fields: [] };
      }
      return defaultHandler(sql);
    });
    const app = await buildApp({
      pool,
      logger: false,
      maxChunksPerSession: 3,
      ingestRatePerIp: 10_000,
      ingestRatePerKey: 10_000,
    });
    try {
      const res = await app.inject({
        method: "POST",
        url: "/ingest",
        headers: {
          "content-type": "text/plain",
          origin: ALLOWED_ORIGIN,
        },
        payload: JSON.stringify(validPayload()),
      });
      assert.equal(res.statusCode, 403);
      assert.deepEqual(res.json(), { ok: false, code: "quota_exceeded" });
    } finally {
      await app.close();
    }
  });

  it("returns 415 for unsupported content-type as bad_request (not 500)", async () => {
    const app = await buildApp({
      pool: makePool(defaultHandler),
      logger: false,
    });
    try {
      const res = await app.inject({
        method: "POST",
        url: "/ingest",
        headers: {
          "content-type": "application/xml",
          origin: ALLOWED_ORIGIN,
        },
        payload: "<x/>",
      });
      assert.equal(res.statusCode, 415);
      assert.deepEqual(res.json(), { ok: false, code: "bad_request" });
    } finally {
      await app.close();
    }
  });
});

describe("OPTIONS /ingest", () => {
  it("returns 204 with CORS headers for an Origin", async () => {
    const app = await buildApp({ pool: makePool(defaultHandler), logger: false });
    try {
      const res = await app.inject({
        method: "OPTIONS",
        url: "/ingest",
        headers: { origin: ALLOWED_ORIGIN },
      });
      assert.equal(res.statusCode, 204);
      assert.equal(res.headers["access-control-allow-origin"], ALLOWED_ORIGIN);
    } finally {
      await app.close();
    }
  });
});

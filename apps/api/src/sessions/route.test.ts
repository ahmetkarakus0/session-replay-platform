import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { gzipSync } from "node:zlib";
import type { Pool, QueryResult } from "pg";
import { buildApp } from "../index.js";

const SESSION_ID = "550e8400-e29b-41d4-a716-446655440000";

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

function emptyResult(): QueryResult {
  return { rows: [], rowCount: 0, command: "SELECT", oid: 0, fields: [] };
}

async function getEvents(pool: Pool, id: string, devReadApi = true) {
  const app = await buildApp({ pool, logger: false, devReadApi });
  try {
    return await app.inject({
      method: "GET",
      url: `/sessions/${id}/events`,
    });
  } finally {
    await app.close();
  }
}

describe("GET /sessions/:id/events", () => {
  it("returns 400 for invalid uuid", async () => {
    const pool = makePool(async () => emptyResult());
    const res = await getEvents(pool, "not-a-uuid");
    assert.equal(res.statusCode, 400);
    assert.deepEqual(res.json(), { error: "invalid_session_id" });
  });

  it("returns 404 when session is missing", async () => {
    const pool = makePool(async (sql) => {
      if (sql.includes("FROM sessions")) {
        return emptyResult();
      }
      return emptyResult();
    });
    const res = await getEvents(pool, SESSION_ID);
    assert.equal(res.statusCode, 404);
    assert.deepEqual(res.json(), { error: "not_found" });
  });

  it("returns 404 when route is not registered (devReadApi false)", async () => {
    const pool = makePool(async () => emptyResult());
    const res = await getEvents(pool, SESSION_ID, false);
    assert.equal(res.statusCode, 404);
  });

  it("gunzips chunks and merges events in seq order", async () => {
    const chunk0 = [
      { type: 2, timestamp: 1000, data: { tag: "a" } },
      { type: 3, timestamp: 1100, data: {} },
    ];
    const chunk1 = [{ type: 5, timestamp: 1200, data: { tag: "er:error" } }];

    const calls: string[] = [];
    const pool = makePool(async (sql) => {
      calls.push(sql);
      if (sql.includes("FROM sessions")) {
        return {
          rows: [{ "?column?": 1 }],
          rowCount: 1,
          command: "SELECT",
          oid: 0,
          fields: [],
        };
      }
      if (sql.includes("FROM session_chunks")) {
        assert.match(sql, /ORDER BY seq/i);
        return {
          rows: [
            { data: gzipSync(Buffer.from(JSON.stringify(chunk0), "utf8")) },
            { data: gzipSync(Buffer.from(JSON.stringify(chunk1), "utf8")) },
          ],
          rowCount: 2,
          command: "SELECT",
          oid: 0,
          fields: [],
        };
      }
      return emptyResult();
    });

    const res = await getEvents(pool, SESSION_ID);
    assert.equal(res.statusCode, 200);
    assert.deepEqual(res.json(), {
      events: [...chunk0, ...chunk1],
    });
  });

  it("returns empty events array when session has no chunks", async () => {
    const pool = makePool(async (sql) => {
      if (sql.includes("FROM sessions")) {
        return {
          rows: [{ "?column?": 1 }],
          rowCount: 1,
          command: "SELECT",
          oid: 0,
          fields: [],
        };
      }
      if (sql.includes("FROM session_chunks")) {
        return emptyResult();
      }
      return emptyResult();
    });

    const res = await getEvents(pool, SESSION_ID);
    assert.equal(res.statusCode, 200);
    assert.deepEqual(res.json(), { events: [] });
  });
});

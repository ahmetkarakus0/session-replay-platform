import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { Pool, QueryResult } from "pg";
import { buildApp } from "../index.js";

const PROJECT_ID = "11111111-1111-1111-1111-111111111111";
const GROUP_ID = "22222222-2222-4222-8222-222222222222";
const SESSION_ID = "550e8400-e29b-41d4-a716-446655440000";
const PROJECT_KEY = "pk_dev_local_0000000000000000";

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

async function inject(
  pool: Pool,
  url: string,
  opts: { devReadApi?: boolean; projectKey?: string } = {},
) {
  const app = await buildApp({
    pool,
    logger: false,
    devReadApi: opts.devReadApi ?? true,
    devProjectKey: opts.projectKey ?? PROJECT_KEY,
  });
  try {
    return await app.inject({ method: "GET", url });
  } finally {
    await app.close();
  }
}

describe("GET /errors", () => {
  it("is not registered when devReadApi is false", async () => {
    const pool = makePool(async () => emptyResult());
    const res = await inject(pool, "/errors", { devReadApi: false });
    assert.equal(res.statusCode, 404);
  });

  it("returns groups with ISO dates and numeric count", async () => {
    const first = new Date("2026-12-01T10:00:00.000Z");
    const last = new Date("2026-12-06T12:00:00.000Z");
    const pool = makePool(async (sql) => {
      if (sql.includes("FROM projects")) {
        return {
          rows: [{ id: PROJECT_ID }],
          rowCount: 1,
          command: "SELECT",
          oid: 0,
          fields: [],
        };
      }
      if (sql.includes("FROM error_groups") && sql.includes("ORDER BY last_seen")) {
        return {
          rows: [
            {
              id: GROUP_ID,
              message: "boom",
              kind: "js",
              count: "3",
              first_seen: first,
              last_seen: last,
            },
          ],
          rowCount: 1,
          command: "SELECT",
          oid: 0,
          fields: [],
        };
      }
      return emptyResult();
    });

    const res = await inject(pool, "/errors?limit=10");
    assert.equal(res.statusCode, 200);
    assert.deepEqual(res.json(), {
      groups: [
        {
          id: GROUP_ID,
          message: "boom",
          kind: "js",
          count: 3,
          firstSeen: first.toISOString(),
          lastSeen: last.toISOString(),
        },
      ],
    });
  });

  it("returns 400 for invalid limit", async () => {
    const pool = makePool(async (sql) => {
      if (sql.includes("FROM projects")) {
        return {
          rows: [{ id: PROJECT_ID }],
          rowCount: 1,
          command: "SELECT",
          oid: 0,
          fields: [],
        };
      }
      return emptyResult();
    });
    const res = await inject(pool, "/errors?limit=999");
    assert.equal(res.statusCode, 400);
    assert.deepEqual(res.json(), { error: "invalid_limit" });
  });
});

describe("GET /errors/:groupId", () => {
  it("returns 400 for invalid uuid", async () => {
    const pool = makePool(async (sql) => {
      if (sql.includes("FROM projects")) {
        return {
          rows: [{ id: PROJECT_ID }],
          rowCount: 1,
          command: "SELECT",
          oid: 0,
          fields: [],
        };
      }
      return emptyResult();
    });
    const res = await inject(pool, "/errors/not-a-uuid");
    assert.equal(res.statusCode, 400);
    assert.deepEqual(res.json(), { error: "invalid_group_id" });
  });

  it("returns 404 when group is missing or outside project", async () => {
    const pool = makePool(async (sql) => {
      if (sql.includes("FROM projects")) {
        return {
          rows: [{ id: PROJECT_ID }],
          rowCount: 1,
          command: "SELECT",
          oid: 0,
          fields: [],
        };
      }
      if (sql.includes("FROM error_groups") && sql.includes("WHERE id")) {
        return emptyResult();
      }
      return emptyResult();
    });
    const res = await inject(pool, `/errors/${GROUP_ID}`);
    assert.equal(res.statusCode, 404);
    assert.deepEqual(res.json(), { error: "not_found" });
  });

  it("returns detail with number-converted ids/offsets and related sessions", async () => {
    const first = new Date("2026-12-01T10:00:00.000Z");
    const last = new Date("2026-12-06T12:00:00.000Z");
    const occurred = new Date("2026-12-06T11:30:00.000Z");
    const started = new Date("2026-12-06T11:00:00.000Z");

    const pool = makePool(async (sql) => {
      if (sql.includes("FROM projects")) {
        return {
          rows: [{ id: PROJECT_ID }],
          rowCount: 1,
          command: "SELECT",
          oid: 0,
          fields: [],
        };
      }
      if (sql.includes("FROM error_groups") && sql.includes("WHERE id")) {
        return {
          rows: [
            {
              id: GROUP_ID,
              message: "boom",
              kind: "promise",
              count: 2,
              first_seen: first,
              last_seen: last,
            },
          ],
          rowCount: 1,
          command: "SELECT",
          oid: 0,
          fields: [],
        };
      }
      if (sql.includes("FROM errors") && sql.includes("ORDER BY occurred_at")) {
        return {
          rows: [
            {
              id: "42",
              session_id: SESSION_ID,
              occurred_at: occurred,
              offset_ms: "15000",
              message: "boom",
              stack: "Error: boom\n    at foo",
              url: "http://localhost:8080/",
            },
          ],
          rowCount: 1,
          command: "SELECT",
          oid: 0,
          fields: [],
        };
      }
      if (sql.includes("FROM sessions")) {
        return {
          rows: [
            {
              id: SESSION_ID,
              started_at: started,
              url: "http://localhost:8080/",
              user_ref: "u1",
              has_error: true,
              error_count: "2",
            },
          ],
          rowCount: 1,
          command: "SELECT",
          oid: 0,
          fields: [],
        };
      }
      return emptyResult();
    });

    const res = await inject(pool, `/errors/${GROUP_ID}`);
    assert.equal(res.statusCode, 200);
    const body = res.json();
    assert.equal(body.kind, "promise");
    assert.equal(body.occurrences[0].id, 42);
    assert.equal(body.occurrences[0].offsetMs, 15000);
    assert.equal(typeof body.occurrences[0].id, "number");
    assert.equal(body.sessions[0].id, SESSION_ID);
    assert.equal(body.sessions[0].errorCount, 2);
    assert.equal(body.sessions[0].userRef, "u1");
    assert.ok(!("meta" in body.occurrences[0]));
  });
});

import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { gzipSync } from "node:zlib";
import {
  authSessionResult,
  emptyResult,
  injectAuthed,
  isAuthSessionQuery,
  makePool,
  rowsResult,
  USER_ID,
} from "../test/helpers.js";

const SESSION_ID = "550e8400-e29b-41d4-a716-446655440000";

describe("GET /sessions/:id/events", () => {
  it("returns 401 without cookie", async () => {
    const pool = makePool(async () => emptyResult());
    const res = await injectAuthed(pool, {
      url: `/sessions/${SESSION_ID}/events`,
      cookie: null,
    });
    assert.equal(res.statusCode, 401);
  });

  it("returns 400 for invalid uuid", async () => {
    const pool = makePool(async (sql) => {
      if (isAuthSessionQuery(sql)) return authSessionResult();
      return emptyResult();
    });
    const res = await injectAuthed(pool, {
      url: `/sessions/not-a-uuid/events`,
    });
    assert.equal(res.statusCode, 400);
    assert.deepEqual(res.json(), { error: "invalid_session_id" });
  });

  it("returns 404 when session is missing or not owned", async () => {
    const pool = makePool(async (sql) => {
      if (isAuthSessionQuery(sql)) return authSessionResult();
      if (sql.includes("FROM sessions") && sql.includes("JOIN projects")) {
        return emptyResult();
      }
      return emptyResult();
    });
    const res = await injectAuthed(pool, {
      url: `/sessions/${SESSION_ID}/events`,
    });
    assert.equal(res.statusCode, 404);
  });

  it("gunzips chunks and merges events in seq order", async () => {
    const chunk0 = [
      { type: 2, timestamp: 1000, data: { tag: "a" } },
      { type: 3, timestamp: 1100, data: {} },
    ];
    const chunk1 = [{ type: 5, timestamp: 1200, data: { tag: "er:error" } }];

    const pool = makePool(async (sql, params) => {
      if (isAuthSessionQuery(sql)) return authSessionResult();
      if (sql.includes("FROM sessions") && sql.includes("JOIN projects")) {
        assert.equal(params?.[1], USER_ID);
        return rowsResult([{ "?column?": 1 }]);
      }
      if (sql.includes("FROM session_chunks")) {
        assert.match(sql, /ORDER BY seq/i);
        return rowsResult([
          { data: gzipSync(Buffer.from(JSON.stringify(chunk0), "utf8")) },
          { data: gzipSync(Buffer.from(JSON.stringify(chunk1), "utf8")) },
        ]);
      }
      return emptyResult();
    });

    const res = await injectAuthed(pool, {
      url: `/sessions/${SESSION_ID}/events`,
    });
    assert.equal(res.statusCode, 200);
    assert.deepEqual(res.json(), {
      events: [...chunk0, ...chunk1],
    });
  });

  it("returns empty events array when session has no chunks", async () => {
    const pool = makePool(async (sql) => {
      if (isAuthSessionQuery(sql)) return authSessionResult();
      if (sql.includes("FROM sessions") && sql.includes("JOIN projects")) {
        return rowsResult([{ "?column?": 1 }]);
      }
      if (sql.includes("FROM session_chunks")) {
        return emptyResult();
      }
      return emptyResult();
    });

    const res = await injectAuthed(pool, {
      url: `/sessions/${SESSION_ID}/events`,
    });
    assert.equal(res.statusCode, 200);
    assert.deepEqual(res.json(), { events: [] });
  });
});

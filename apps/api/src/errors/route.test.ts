import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  authSessionResult,
  emptyResult,
  injectAuthed,
  isAuthSessionQuery,
  makePool,
  rowsResult,
  USER_ID,
} from "../test/helpers.js";

const PROJECT_ID = "11111111-1111-4111-8111-111111111111";
const GROUP_ID = "22222222-2222-4222-8222-222222222222";
const SESSION_ID = "550e8400-e29b-41d4-a716-446655440000";

describe("GET /projects/:projectId/errors", () => {
  it("returns 401 without session cookie", async () => {
    const pool = makePool(async () => emptyResult());
    const res = await injectAuthed(pool, {
      url: `/projects/${PROJECT_ID}/errors`,
      cookie: null,
    });
    assert.equal(res.statusCode, 401);
  });

  it("returns 404 when project is not owned", async () => {
    const pool = makePool(async (sql) => {
      if (isAuthSessionQuery(sql)) return authSessionResult();
      if (sql.includes("FROM projects")) return emptyResult();
      return emptyResult();
    });
    const res = await injectAuthed(pool, {
      url: `/projects/${PROJECT_ID}/errors`,
    });
    assert.equal(res.statusCode, 404);
  });

  it("returns groups with ISO dates and numeric count", async () => {
    const first = new Date("2026-12-01T10:00:00.000Z");
    const last = new Date("2026-12-06T12:00:00.000Z");
    const pool = makePool(async (sql, params) => {
      if (isAuthSessionQuery(sql)) return authSessionResult();
      if (sql.includes("FROM projects") && sql.includes("owner_id")) {
        assert.equal(params?.[1], USER_ID);
        return rowsResult([{ id: PROJECT_ID }]);
      }
      if (sql.includes("FROM error_groups") && sql.includes("ORDER BY last_seen")) {
        return rowsResult([
          {
            id: GROUP_ID,
            message: "boom",
            kind: "js",
            count: "3",
            first_seen: first,
            last_seen: last,
          },
        ]);
      }
      return emptyResult();
    });

    const res = await injectAuthed(pool, {
      url: `/projects/${PROJECT_ID}/errors?limit=10`,
    });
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
      if (isAuthSessionQuery(sql)) return authSessionResult();
      if (sql.includes("FROM projects")) {
        return rowsResult([{ id: PROJECT_ID }]);
      }
      return emptyResult();
    });
    const res = await injectAuthed(pool, {
      url: `/projects/${PROJECT_ID}/errors?limit=999`,
    });
    assert.equal(res.statusCode, 400);
    assert.deepEqual(res.json(), { error: "invalid_limit" });
  });
});

describe("GET /projects/:projectId/errors/:groupId", () => {
  it("returns 400 for invalid uuid", async () => {
    const pool = makePool(async (sql) => {
      if (isAuthSessionQuery(sql)) return authSessionResult();
      return emptyResult();
    });
    const res = await injectAuthed(pool, {
      url: `/projects/${PROJECT_ID}/errors/not-a-uuid`,
    });
    assert.equal(res.statusCode, 400);
    assert.deepEqual(res.json(), { error: "invalid_group_id" });
  });

  it("returns 404 when group is missing", async () => {
    const pool = makePool(async (sql) => {
      if (isAuthSessionQuery(sql)) return authSessionResult();
      if (sql.includes("FROM projects")) {
        return rowsResult([{ id: PROJECT_ID }]);
      }
      if (sql.includes("FROM error_groups") && sql.includes("WHERE id")) {
        return emptyResult();
      }
      return emptyResult();
    });
    const res = await injectAuthed(pool, {
      url: `/projects/${PROJECT_ID}/errors/${GROUP_ID}`,
    });
    assert.equal(res.statusCode, 404);
  });

  it("returns detail with number-converted ids/offsets and related sessions", async () => {
    const first = new Date("2026-12-01T10:00:00.000Z");
    const last = new Date("2026-12-06T12:00:00.000Z");
    const occurred = new Date("2026-12-06T11:30:00.000Z");
    const started = new Date("2026-12-06T11:00:00.000Z");

    const pool = makePool(async (sql) => {
      if (isAuthSessionQuery(sql)) return authSessionResult();
      if (sql.includes("FROM projects") && sql.includes("owner_id")) {
        return rowsResult([{ id: PROJECT_ID }]);
      }
      if (sql.includes("FROM error_groups") && sql.includes("WHERE id")) {
        return rowsResult([
          {
            id: GROUP_ID,
            message: "boom",
            kind: "promise",
            count: 2,
            first_seen: first,
            last_seen: last,
          },
        ]);
      }
      if (sql.includes("FROM errors") && sql.includes("ORDER BY occurred_at")) {
        return rowsResult([
          {
            id: "42",
            session_id: SESSION_ID,
            occurred_at: occurred,
            offset_ms: "15000",
            message: "boom",
            stack: "Error: boom\n    at foo",
            url: "http://localhost:8080/",
          },
        ]);
      }
      if (sql.includes("FROM sessions")) {
        return rowsResult([
          {
            id: SESSION_ID,
            started_at: started,
            url: "http://localhost:8080/",
            user_ref: "u1",
            has_error: true,
            error_count: "2",
          },
        ]);
      }
      return emptyResult();
    });

    const res = await injectAuthed(pool, {
      url: `/projects/${PROJECT_ID}/errors/${GROUP_ID}`,
    });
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

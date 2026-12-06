import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { gunzipSync } from "node:zlib";
import type { IngestRequest } from "@errorreplay/shared";
import type { PoolClient, QueryResult } from "pg";
import {
  insertChunk,
  insertErrors,
  normalizeCapturedError,
  SessionNotFoundError,
  SessionProjectMismatchError,
  upsertSession,
} from "./store.js";

function mockClient(handlers: {
  query: (sql: string, params?: unknown[]) => Promise<QueryResult>;
}): PoolClient {
  return { query: handlers.query } as unknown as PoolClient;
}

const projectId = "11111111-1111-1111-1111-111111111111";
const sessionId = "550e8400-e29b-41d4-a716-446655440000";

function seq0Body(over: Partial<IngestRequest> = {}): IngestRequest {
  const events = (over.events ?? [
    { type: 2, timestamp: 1_700_000_000_100, data: { href: "/" } },
    { type: 3, timestamp: 1_700_000_000_200, data: {} },
  ]) as IngestRequest["events"];

  const body: IngestRequest = {
    v: 1,
    publicKey: "pk_test",
    sessionId,
    seq: over.seq ?? 0,
    events,
    errors: over.errors ?? [],
  };

  if (over.seq !== 1) {
    body.session = over.session ?? {
      startedAt: 1_700_000_000_000,
      url: "http://localhost:5173/",
      userAgent: "test",
    };
  }
  if (over.publicKey !== undefined) body.publicKey = over.publicKey;
  if (over.sessionId !== undefined) body.sessionId = over.sessionId;
  if (over.userRef !== undefined) body.userRef = over.userRef;

  return body;
}

describe("upsertSession", () => {
  it("throws SessionProjectMismatchError when ON CONFLICT write is skipped", async () => {
    const client = mockClient({
      async query() {
        return { rows: [], rowCount: 0, command: "INSERT", oid: 0, fields: [] };
      },
    });
    await assert.rejects(
      () => upsertSession(client, projectId, seq0Body()),
      SessionProjectMismatchError,
    );
  });

  it("throws SessionNotFoundError for seq > 0 when no row updated", async () => {
    const client = mockClient({
      async query() {
        return { rows: [], rowCount: 0, command: "UPDATE", oid: 0, fields: [] };
      },
    });
    await assert.rejects(
      () => upsertSession(client, projectId, seq0Body({ seq: 1 })),
      SessionNotFoundError,
    );
  });

  it("returns started_at epoch ms", async () => {
    const started = new Date("2023-11-14T22:13:20.000Z");
    const client = mockClient({
      async query() {
        return {
          rows: [{ project_id: projectId, started_at: started }],
          rowCount: 1,
          command: "INSERT",
          oid: 0,
          fields: [],
        };
      },
    });
    const ms = await upsertSession(client, projectId, seq0Body());
    assert.equal(ms, started.getTime());
  });
});

describe("normalizeCapturedError", () => {
  it("fills empty message and clamps skewed ts", () => {
    const now = 1_700_000_000_000;
    const out = normalizeCapturedError(
      {
        kind: "js",
        message: "   ",
        ts: now - 48 * 60 * 60 * 1000,
        url: "http://x/",
      },
      now,
    );
    assert.equal(out.message, "(no message)");
    assert.equal(out.ts, now);
  });
});

describe("insertErrors", () => {
  it("upserts group, inserts error, bumps counts", async () => {
    const calls: string[] = [];
    const client = mockClient({
      async query(sql) {
        calls.push(sql);
        if (sql.includes("INSERT INTO error_groups")) {
          return {
            rows: [{ id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa" }],
            rowCount: 1,
            command: "INSERT",
            oid: 0,
            fields: [],
          };
        }
        if (sql.includes("INSERT INTO errors")) {
          return {
            rows: [{ id: "1" }],
            rowCount: 1,
            command: "INSERT",
            oid: 0,
            fields: [],
          };
        }
        return { rows: [], rowCount: 1, command: "UPDATE", oid: 0, fields: [] };
      },
    });

    const body = seq0Body({
      events: [],
      errors: [
        {
          kind: "js",
          message: "boom",
          ts: 1_700_000_000_500,
          url: "http://localhost/",
          stack: "Error: boom\n    at fn (app.js:1:1)",
        },
      ],
    });
    const n = await insertErrors(client, projectId, body, 1_700_000_000_000);
    assert.equal(n, 1);
    assert.ok(calls.some((s) => s.includes("INSERT INTO error_groups")));
    assert.ok(calls.some((s) => s.includes("INSERT INTO errors")));
    assert.ok(calls.some((s) => s.includes("count = count + 1")));
    assert.ok(calls.some((s) => s.includes("has_error")));
  });

  it("does not bump counters when error insert is a dedupe miss", async () => {
    const calls: string[] = [];
    const client = mockClient({
      async query(sql) {
        calls.push(sql);
        if (sql.includes("INSERT INTO error_groups")) {
          return {
            rows: [{ id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa" }],
            rowCount: 1,
            command: "INSERT",
            oid: 0,
            fields: [],
          };
        }
        if (sql.includes("INSERT INTO errors")) {
          return { rows: [], rowCount: 0, command: "INSERT", oid: 0, fields: [] };
        }
        return { rows: [], rowCount: 0, command: "UPDATE", oid: 0, fields: [] };
      },
    });

    const body = seq0Body({
      events: [],
      errors: [
        {
          kind: "manual",
          message: "x",
          ts: 1_700_000_000_500,
          url: "http://localhost/",
        },
      ],
    });
    const n = await insertErrors(client, projectId, body, 1_700_000_000_000);
    assert.equal(n, 0);
    assert.equal(calls.some((s) => s.includes("count = count + 1")), false);
    assert.equal(calls.some((s) => s.includes("has_error")), false);
  });
});

describe("insertChunk", () => {
  it("returns false and skips insert when events is empty", async () => {
    let called = false;
    const client = mockClient({
      async query() {
        called = true;
        return { rows: [], rowCount: 0, command: "INSERT", oid: 0, fields: [] };
      },
    });
    const inserted = await insertChunk(client, seq0Body({ events: [] }));
    assert.equal(inserted, false);
    assert.equal(called, false);
  });

  it("gzips events and bumps counters only when insert returns a row", async () => {
    const calls: { sql: string; params: unknown[] | undefined }[] = [];
    const client = mockClient({
      async query(sql, params) {
        calls.push({ sql, params });
        if (sql.includes("INSERT INTO session_chunks")) {
          return {
            rows: [{ session_id: sessionId }],
            rowCount: 1,
            command: "INSERT",
            oid: 0,
            fields: [],
          };
        }
        return { rows: [], rowCount: 1, command: "UPDATE", oid: 0, fields: [] };
      },
    });

    const body = seq0Body();
    const inserted = await insertChunk(client, body);
    assert.equal(inserted, true);

    const insertCall = calls.find((c) => c.sql.includes("INSERT INTO session_chunks"));
    assert.ok(insertCall?.params);
    const compressed = insertCall.params[2] as Buffer;
    const roundtrip = JSON.parse(gunzipSync(compressed).toString("utf8"));
    assert.equal(roundtrip.length, 2);
    assert.equal(insertCall.params[4], 1_700_000_000_100);
    assert.equal(insertCall.params[5], 1_700_000_000_200);

    assert.ok(calls.some((c) => c.sql.includes("chunk_count")));
  });

  it("does not bump counters on idempotent retry (DO NOTHING)", async () => {
    const calls: string[] = [];
    const client = mockClient({
      async query(sql) {
        calls.push(sql);
        return { rows: [], rowCount: 0, command: "INSERT", oid: 0, fields: [] };
      },
    });
    const inserted = await insertChunk(client, seq0Body());
    assert.equal(inserted, false);
    assert.equal(calls.some((s) => s.includes("chunk_count")), false);
  });
});

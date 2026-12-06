import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { LIMITS, PROTOCOL_VERSION, type ReplayEvent } from "@errorreplay/shared";
import { SessionManager } from "./session.js";
import {
  buildEnvelope,
  parseRetryAfterMs,
  splitBatch,
  Transport,
  BEACON_MAX_BYTES,
  MAX_RETRIES,
} from "./transport.js";

function fakeEvent(n: number, pad = 0): ReplayEvent {
  return {
    type: 3,
    timestamp: n,
    data: { n, pad: "x".repeat(pad) },
  } as unknown as ReplayEvent;
}

function memoryStore() {
  const data = new Map<string, string>();
  return {
    getItem(key: string): string | null {
      return data.get(key) ?? null;
    },
    setItem(key: string, value: string): void {
      data.set(key, value);
    },
    removeItem(key: string): void {
      data.delete(key);
    },
  };
}

function memorySession(id = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa"): SessionManager {
  return new SessionManager({
    storage: memoryStore(),
    now: () => 1_700_000_000_000,
    createId: () => id,
  });
}

describe("buildEnvelope", () => {
  it("includes session meta only for seq 0", () => {
    const session = memorySession();
    const body0 = buildEnvelope({
      publicKey: "pk_test",
      session,
      seq: 0,
      events: [fakeEvent(1)],
      errors: [],
    });
    const parsed0 = JSON.parse(body0) as {
      v: number;
      session?: unknown;
      seq: number;
    };
    assert.equal(parsed0.v, PROTOCOL_VERSION);
    assert.equal(parsed0.seq, 0);
    assert.ok(parsed0.session);

    session.ack(0);
    const body1 = buildEnvelope({
      publicKey: "pk_test",
      session,
      seq: 1,
      events: [fakeEvent(2)],
      errors: [],
    });
    const parsed1 = JSON.parse(body1) as { session?: unknown };
    assert.equal(parsed1.session, undefined);
  });

  it("truncates userRef", () => {
    const session = memorySession();
    const body = buildEnvelope({
      publicKey: "pk_test",
      session,
      seq: 0,
      events: [],
      errors: [],
      userRef: "u".repeat(600),
    });
    const parsed = JSON.parse(body) as { userRef: string };
    assert.equal(parsed.userRef.length, 500);
  });
});

describe("splitBatch", () => {
  it("splits by max event count", () => {
    const events = Array.from({ length: 5 }, (_, i) => fakeEvent(i));
    const chunks = splitBatch(
      { events, errors: [] },
      {
        maxEvents: 2,
        maxBodyBytes: LIMITS.MAX_BODY_BYTES,
        estimate: () => 1,
      },
    );
    assert.equal(chunks.length, 3);
    assert.equal(chunks[0]?.events.length, 2);
    assert.equal(chunks[1]?.events.length, 2);
    assert.equal(chunks[2]?.events.length, 1);
  });

  it("splits by estimated body size", () => {
    const events = [fakeEvent(1, 100), fakeEvent(2, 100), fakeEvent(3, 100)];
    const chunks = splitBatch(
      { events, errors: [] },
      {
        maxEvents: 2000,
        maxBodyBytes: 250,
        estimate: (evs) => evs.reduce((n, e) => n + JSON.stringify(e).length, 0),
      },
    );
    assert.ok(chunks.length >= 2);
    for (const c of chunks) {
      const size = c.events.reduce((n, e) => n + JSON.stringify(e).length, 0);
      // first event in a chunk may exceed alone; subsequent must fit
      if (c.events.length > 1) assert.ok(size <= 250 + 50);
    }
  });

  it("respects beacon max when provided", () => {
    const events = Array.from({ length: 10 }, (_, i) => fakeEvent(i, 8_000));
    const chunks = splitBatch(
      { events, errors: [] },
      {
        maxEvents: LIMITS.MAX_EVENTS_PER_BATCH,
        maxBodyBytes: LIMITS.MAX_BODY_BYTES,
        maxBeaconBytes: BEACON_MAX_BYTES,
        estimate: (evs) => JSON.stringify(evs).length + 200,
      },
    );
    assert.ok(chunks.length > 1);
    for (const c of chunks) {
      assert.ok(JSON.stringify(c.events).length + 200 <= BEACON_MAX_BYTES + 8_000);
    }
  });
});

describe("Transport", () => {
  it("sends sequentially and retries with the same seq", async () => {
    const session = memorySession();
    const bodies: string[] = [];
    let calls = 0;
    const fetchFn = async (_url: string | URL | Request, init?: RequestInit) => {
      calls += 1;
      bodies.push(String(init?.body ?? ""));
      if (calls === 1) {
        return new Response(JSON.stringify({ ok: false, code: "rate_limited" }), {
          status: 429,
        });
      }
      return new Response(JSON.stringify({ ok: true }), { status: 200 });
    };

    const delays: number[] = [];
    const transport = new Transport({
      endpoint: "http://localhost:4000/ingest",
      publicKey: "pk_test",
      session,
      fetchFn: fetchFn as typeof fetch,
      schedule: (fn, ms) => {
        delays.push(ms);
        fn();
        return 0 as unknown as ReturnType<typeof setTimeout>;
      },
      clearSchedule: () => {},
    });

    transport.enqueue({ events: [fakeEvent(1)], errors: [] });
    // allow microtasks to flush
    await new Promise((r) => setImmediate(r));
    await new Promise((r) => setImmediate(r));

    assert.ok(calls >= 2);
    const seqs = bodies.map((b) => (JSON.parse(b) as { seq: number }).seq);
    assert.equal(seqs[0], 0);
    assert.equal(seqs[1], 0);
    assert.equal(session.seq, 1);
    assert.equal(session.acked0, true);
    assert.ok(delays[0]! >= 1000);
  });

  it("does not advance seq until success; next batch gets next seq", async () => {
    const session = memorySession();
    const seqs: number[] = [];
    const fetchFn = async (_url: string | URL | Request, init?: RequestInit) => {
      seqs.push((JSON.parse(String(init?.body)) as { seq: number }).seq);
      return new Response(JSON.stringify({ ok: true }), { status: 200 });
    };

    const transport = new Transport({
      endpoint: "http://localhost:4000/ingest",
      publicKey: "pk_test",
      session,
      fetchFn: fetchFn as typeof fetch,
      schedule: (fn) => {
        fn();
        return 0 as unknown as ReturnType<typeof setTimeout>;
      },
      clearSchedule: () => {},
    });

    transport.enqueue({ events: [fakeEvent(1)], errors: [] });
    await new Promise((r) => setImmediate(r));
    transport.enqueue({ events: [fakeEvent(2)], errors: [] });
    await new Promise((r) => setImmediate(r));
    await new Promise((r) => setImmediate(r));

    assert.deepEqual(seqs, [0, 1]);
    assert.equal(session.seq, 2);
  });

  it("treats quota_exceeded as fatal (no retry)", async () => {
    let calls = 0;
    const fetchFn = async () => {
      calls += 1;
      return new Response(JSON.stringify({ ok: false, code: "quota_exceeded" }), {
        status: 403,
      });
    };

    const transport = new Transport({
      endpoint: "http://localhost:4000/ingest",
      publicKey: "pk_test",
      session: memorySession(),
      fetchFn: fetchFn as typeof fetch,
      schedule: (fn) => {
        fn();
        return 0 as unknown as ReturnType<typeof setTimeout>;
      },
      clearSchedule: () => {},
    });

    transport.enqueue({ events: [fakeEvent(1)], errors: [] });
    await new Promise((r) => setImmediate(r));
    await new Promise((r) => setImmediate(r));

    assert.equal(calls, 1);
    assert.equal(transport.pendingCount, 0);
  });

  it("respects Retry-After on 429", async () => {
    const session = memorySession();
    let calls = 0;
    const fetchFn = async () => {
      calls += 1;
      if (calls === 1) {
        return new Response(JSON.stringify({ ok: false, code: "rate_limited" }), {
          status: 429,
          headers: { "Retry-After": "7" },
        });
      }
      return new Response(JSON.stringify({ ok: true }), { status: 200 });
    };

    const delays: number[] = [];
    const transport = new Transport({
      endpoint: "http://localhost:4000/ingest",
      publicKey: "pk_test",
      session,
      fetchFn: fetchFn as typeof fetch,
      schedule: (fn, ms) => {
        delays.push(ms);
        fn();
        return 0 as unknown as ReturnType<typeof setTimeout>;
      },
      clearSchedule: () => {},
    });

    transport.enqueue({ events: [fakeEvent(1)], errors: [] });
    await new Promise((r) => setImmediate(r));
    await new Promise((r) => setImmediate(r));

    assert.ok(calls >= 2);
    assert.ok(delays[0]! >= 7_000);
  });

  it("drops after max retries and rotates if seq 0 never acked", async () => {
    let calls = 0;
    const fetchFn = async () => {
      calls += 1;
      return new Response(JSON.stringify({ ok: false, code: "rate_limited" }), {
        status: 429,
      });
    };

    let n = 0;
    const rotating = new SessionManager({
      storage: memoryStore(),
      now: () => 1,
      createId: () => {
        n += 1;
        return `00000000-0000-4000-8000-00000000000${n}`;
      },
    });
    const firstId = rotating.id;
    const transport = new Transport({
      endpoint: "http://localhost:4000/ingest",
      publicKey: "pk_test",
      session: rotating,
      fetchFn: fetchFn as typeof fetch,
      schedule: (fn) => {
        fn();
        return 0 as unknown as ReturnType<typeof setTimeout>;
      },
      clearSchedule: () => {},
    });

    transport.enqueue({ events: [fakeEvent(1)], errors: [] });
    for (let i = 0; i < MAX_RETRIES + 3; i++) {
      await new Promise((r) => setImmediate(r));
    }

    assert.equal(calls, MAX_RETRIES);
    assert.equal(transport.pendingCount, 0);
    assert.notEqual(rotating.id, firstId);
    assert.equal(rotating.seq, 0);
    assert.ok(n >= 2);
  });
});

describe("parseRetryAfterMs", () => {
  it("parses delta-seconds", () => {
    assert.equal(parseRetryAfterMs("3"), 3_000);
    assert.equal(parseRetryAfterMs("0"), 0);
  });

  it("returns null for missing/invalid", () => {
    assert.equal(parseRetryAfterMs(null), null);
    assert.equal(parseRetryAfterMs(""), null);
    assert.equal(parseRetryAfterMs("nope"), null);
  });
});

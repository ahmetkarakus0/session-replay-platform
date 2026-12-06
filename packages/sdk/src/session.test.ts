import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  createSessionId,
  SessionManager,
  SESSION_STORAGE_KEY,
  type SessionStore,
} from "./session.js";

class FakeStore implements SessionStore {
  data = new Map<string, string>();
  getItem(key: string): string | null {
    return this.data.get(key) ?? null;
  }
  setItem(key: string, value: string): void {
    this.data.set(key, value);
  }
  removeItem(key: string): void {
    this.data.delete(key);
  }
}

describe("createSessionId", () => {
  it("returns a UUID-shaped string", () => {
    const id = createSessionId();
    assert.match(
      id,
      /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i,
    );
  });
});

describe("SessionManager", () => {
  it("creates a fresh session and persists it", () => {
    const store = new FakeStore();
    let now = 1_000;
    const mgr = new SessionManager({
      storage: store,
      now: () => now,
      createId: () => "11111111-1111-4111-8111-111111111111",
    });

    assert.equal(mgr.id, "11111111-1111-4111-8111-111111111111");
    assert.equal(mgr.seq, 0);
    assert.equal(mgr.acked0, false);
    assert.ok(store.getItem(SESSION_STORAGE_KEY));
  });

  it("restores from storage within idle window", () => {
    const store = new FakeStore();
    store.setItem(
      SESSION_STORAGE_KEY,
      JSON.stringify({
        id: "22222222-2222-4222-8222-222222222222",
        seq: 3,
        startedAt: 100,
        lastActivity: 500,
        acked0: true,
      }),
    );
    const mgr = new SessionManager({
      storage: store,
      now: () => 500 + 60_000,
      idleTimeoutMs: 30 * 60_000,
    });
    assert.equal(mgr.id, "22222222-2222-4222-8222-222222222222");
    assert.equal(mgr.seq, 3);
    assert.equal(mgr.acked0, true);
  });

  it("rotates after idle timeout", () => {
    const store = new FakeStore();
    store.setItem(
      SESSION_STORAGE_KEY,
      JSON.stringify({
        id: "22222222-2222-4222-8222-222222222222",
        seq: 3,
        startedAt: 100,
        lastActivity: 500,
        acked0: true,
      }),
    );
    let now = 500 + 31 * 60_000;
    const mgr = new SessionManager({
      storage: store,
      now: () => now,
      idleTimeoutMs: 30 * 60_000,
      createId: () => "33333333-3333-4333-8333-333333333333",
    });
    assert.equal(mgr.id, "33333333-3333-4333-8333-333333333333");
    assert.equal(mgr.seq, 0);
    assert.equal(mgr.acked0, false);
  });

  it("touch() rotates when idle exceeded", () => {
    let now = 1_000;
    const mgr = new SessionManager({
      storage: new FakeStore(),
      now: () => now,
      idleTimeoutMs: 1_000,
      createId: () => `id-${now}`,
    });
    const first = mgr.id;
    now = 3_000;
    const rotated = mgr.touch();
    assert.equal(rotated, true);
    assert.notEqual(mgr.id, first);
    assert.equal(mgr.seq, 0);
  });

  it("ack advances seq and sets acked0", () => {
    const mgr = new SessionManager({
      storage: new FakeStore(),
      now: () => 1,
      createId: () => "44444444-4444-4444-8444-444444444444",
    });
    mgr.ack(0);
    assert.equal(mgr.acked0, true);
    assert.equal(mgr.seq, 1);
    mgr.ack(1);
    assert.equal(mgr.seq, 2);
  });

  it("ack ignores mismatched seq", () => {
    const mgr = new SessionManager({
      storage: new FakeStore(),
      now: () => 1,
      createId: () => "55555555-5555-4555-8555-555555555555",
    });
    mgr.ack(5);
    assert.equal(mgr.seq, 0);
    assert.equal(mgr.acked0, false);
  });
});

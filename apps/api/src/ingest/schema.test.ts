import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { PROTOCOL_VERSION } from "@errorreplay/shared";
import { ingestRequestSchema } from "./schema.js";

const base = {
  v: PROTOCOL_VERSION,
  publicKey: "pk_dev_local_0000000000000000",
  sessionId: "550e8400-e29b-41d4-a716-446655440000",
  seq: 0,
  session: {
    startedAt: Date.now(),
    url: "http://localhost:5173/",
    userAgent: "test",
  },
  events: [{ type: 2, timestamp: 1_700_000_000_000, data: {} }],
  errors: [],
};

describe("ingestRequestSchema", () => {
  it("accepts a valid seq 0 payload", () => {
    const result = ingestRequestSchema.safeParse(base);
    assert.equal(result.success, true);
  });

  it("rejects seq 0 without session", () => {
    const { session: _, ...rest } = base;
    const result = ingestRequestSchema.safeParse(rest);
    assert.equal(result.success, false);
  });

  it("allows seq > 0 without session", () => {
    const { session: _, ...rest } = base;
    const result = ingestRequestSchema.safeParse({ ...rest, seq: 1 });
    assert.equal(result.success, true);
  });

  it("rejects non-uuid sessionId", () => {
    const result = ingestRequestSchema.safeParse({ ...base, sessionId: "nope" });
    assert.equal(result.success, false);
  });

  it("rejects wrong protocol version via literal", () => {
    const result = ingestRequestSchema.safeParse({ ...base, v: 2 });
    assert.equal(result.success, false);
  });

  it("rejects oversized error meta JSON", () => {
    const result = ingestRequestSchema.safeParse({
      ...base,
      errors: [
        {
          kind: "manual",
          message: "x",
          ts: Date.now(),
          url: "http://localhost/",
          meta: { blob: "x".repeat(5_000) },
        },
      ],
    });
    assert.equal(result.success, false);
  });

  it("accepts errors-only payload", () => {
    const result = ingestRequestSchema.safeParse({
      ...base,
      events: [],
      errors: [
        {
          kind: "js",
          message: "boom",
          ts: Date.now(),
          url: "http://localhost/",
        },
      ],
    });
    assert.equal(result.success, true);
  });

  it("rejects unsafe / huge timestamps", () => {
    assert.equal(
      ingestRequestSchema.safeParse({
        ...base,
        events: [{ type: 2, timestamp: 1e20, data: {} }],
      }).success,
      false,
    );
    assert.equal(
      ingestRequestSchema.safeParse({
        ...base,
        session: { ...base.session, startedAt: 0 },
      }).success,
      false,
    );
  });

  it("rejects seq above max chunks", () => {
    const result = ingestRequestSchema.safeParse({ ...base, seq: 5_001 });
    assert.equal(result.success, false);
  });
});

import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  generateSessionToken,
  hashSessionToken,
  SESSION_MAX_AGE_SEC,
  sessionExpiresAt,
} from "./session.js";

describe("session helpers", () => {
  it("generates base64url tokens and stable sha256 hashes", () => {
    const a = generateSessionToken();
    const b = generateSessionToken();
    assert.notEqual(a, b);
    assert.match(a, /^[A-Za-z0-9_-]+$/);
    assert.equal(hashSessionToken(a).length, 64);
    assert.equal(hashSessionToken(a), hashSessionToken(a));
  });

  it("expires in 7 days", () => {
    const from = new Date("2026-01-01T00:00:00.000Z");
    const exp = sessionExpiresAt(from);
    assert.equal(
      exp.getTime() - from.getTime(),
      SESSION_MAX_AGE_SEC * 1000,
    );
  });
});

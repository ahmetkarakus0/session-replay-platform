import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { FailureCounter, FixedWindowLimiter } from "./limiter.js";

describe("FixedWindowLimiter", () => {
  it("allows up to maxHits then denies with retryAfter", () => {
    const limiter = new FixedWindowLimiter({
      windowMs: 60_000,
      maxHits: 3,
      sweepIntervalMs: 0,
    });
    const now = 1_000_000;
    assert.equal(limiter.hit("ip:1", now).allowed, true);
    assert.equal(limiter.hit("ip:1", now).allowed, true);
    assert.equal(limiter.hit("ip:1", now).allowed, true);
    const denied = limiter.hit("ip:1", now);
    assert.equal(denied.allowed, false);
    assert.ok(denied.retryAfterSec >= 1);
    limiter.stop();
  });

  it("resets after the window elapses", () => {
    const limiter = new FixedWindowLimiter({
      windowMs: 10_000,
      maxHits: 1,
      sweepIntervalMs: 0,
    });
    const start = 5_000_000;
    assert.equal(limiter.hit("k", start).allowed, true);
    assert.equal(limiter.hit("k", start).allowed, false);
    assert.equal(limiter.hit("k", start + 10_000).allowed, true);
    limiter.stop();
  });

  it("tracks keys independently", () => {
    const limiter = new FixedWindowLimiter({
      windowMs: 60_000,
      maxHits: 1,
      sweepIntervalMs: 0,
    });
    const now = 1;
    assert.equal(limiter.hit("a", now).allowed, true);
    assert.equal(limiter.hit("b", now).allowed, true);
    assert.equal(limiter.hit("a", now).allowed, false);
    assert.equal(limiter.hit("b", now).allowed, false);
    limiter.stop();
  });
});

describe("FailureCounter", () => {
  it("blocks after maxFailures within the window", () => {
    const counter = new FailureCounter({
      windowMs: 15 * 60_000,
      maxFailures: 5,
      sweepIntervalMs: 0,
    });
    const now = 1_000_000;
    for (let i = 0; i < 5; i++) {
      assert.equal(counter.isBlocked("k", now), false);
      counter.recordFailure("k", now);
    }
    assert.equal(counter.isBlocked("k", now), true);
    counter.clear("k");
    assert.equal(counter.isBlocked("k", now), false);
    counter.stop();
  });

  it("resets after the window elapses", () => {
    const counter = new FailureCounter({
      windowMs: 1_000,
      maxFailures: 2,
      sweepIntervalMs: 0,
    });
    const start = 5_000_000;
    counter.recordFailure("k", start);
    counter.recordFailure("k", start);
    assert.equal(counter.isBlocked("k", start), true);
    assert.equal(counter.isBlocked("k", start + 1_000), false);
    counter.stop();
  });
});

import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  _resetThrottleForTests,
  clearFailures,
  isThrottled,
  recordFailure,
  THROTTLE,
  throttleKey,
} from "./throttle.js";

describe("throttle", () => {
  it("blocks after MAX_FAILURES within the window", () => {
    _resetThrottleForTests();
    const key = throttleKey("127.0.0.1", "a@b.co");
    const now = 1_000_000;
    for (let i = 0; i < THROTTLE.MAX_FAILURES; i++) {
      assert.equal(isThrottled(key, now), false);
      recordFailure(key, now);
    }
    assert.equal(isThrottled(key, now), true);
    clearFailures(key);
    assert.equal(isThrottled(key, now), false);
  });

  it("resets after the window elapses", () => {
    _resetThrottleForTests();
    const key = throttleKey("1", "x@y.z");
    const start = 5_000_000;
    for (let i = 0; i < THROTTLE.MAX_FAILURES; i++) {
      recordFailure(key, start);
    }
    assert.equal(isThrottled(key, start), true);
    assert.equal(isThrottled(key, start + THROTTLE.WINDOW_MS), false);
  });
});

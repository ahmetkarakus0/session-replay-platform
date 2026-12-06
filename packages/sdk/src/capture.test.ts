import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { CapturedError } from "@errorreplay/shared";
import {
  ERROR_RATE_LIMIT_PER_MIN,
  extractErrorParts,
  serializeArg,
  startCapture,
  truncate,
} from "./capture.js";

describe("serializeArg / truncate", () => {
  it("handles circular objects", () => {
    const a: { self?: unknown } = {};
    a.self = a;
    const s = serializeArg(a);
    assert.ok(s.includes("[Circular]"));
  });

  it("truncates long strings", () => {
    assert.equal(truncate("abcdef", 3), "abc");
    assert.equal(serializeArg("x".repeat(1000), 50).length, 50);
  });
});

describe("extractErrorParts", () => {
  it("reads Error message and stack", () => {
    const err = new Error("boom");
    const parts = extractErrorParts(err);
    assert.equal(parts.message, "boom");
    assert.ok(parts.stack);
  });

  it("stringifies non-errors", () => {
    assert.equal(extractErrorParts(42).message, "42");
  });
});

describe("startCapture rate limit / dedupe", () => {
  it("dedupes identical errors within 1s", () => {
    const errors: CapturedError[] = [];
    let t = 1_000;
    const handle = startCapture({
      pushError: (e) => errors.push(e),
      now: () => t,
      getUrl: () => "http://test/",
    });

    const err = new Error("same");
    handle.captureException(err);
    handle.captureException(err);
    assert.equal(errors.length, 1);

    t += 2_000;
    handle.captureException(err);
    assert.equal(errors.length, 2);
    handle.stop();
  });

  it("caps at 30 errors per minute", () => {
    const errors: CapturedError[] = [];
    let t = 10_000;
    const handle = startCapture({
      pushError: (e) => errors.push(e),
      now: () => t,
      getUrl: () => "http://test/",
    });

    for (let i = 0; i < ERROR_RATE_LIMIT_PER_MIN + 20; i++) {
      t += 2; // avoid 1s dedupe
      handle.captureException(new Error(`e-${i}`));
    }
    assert.equal(errors.length, ERROR_RATE_LIMIT_PER_MIN);
    handle.stop();
  });

  it("emits er:error custom event markers", () => {
    const tags: string[] = [];
    const handle = startCapture({
      pushError: () => {},
      addCustomEvent: (tag) => tags.push(tag),
      now: () => 1,
      getUrl: () => "http://test/",
    });
    handle.captureException(new Error("x"));
    assert.deepEqual(tags, ["er:error"]);
    handle.stop();
  });
});

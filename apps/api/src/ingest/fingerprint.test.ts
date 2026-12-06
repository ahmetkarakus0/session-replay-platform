import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  fingerprintError,
  firstFrame,
  normalizeMessage,
} from "./fingerprint.js";

describe("normalizeMessage", () => {
  it("collapses digits and uuids", () => {
    assert.equal(
      normalizeMessage("User 123 not found"),
      normalizeMessage("User 456 not found"),
    );
    assert.equal(
      normalizeMessage("id=550e8400-e29b-41d4-a716-446655440000 boom"),
      normalizeMessage("id=11111111-1111-4111-8111-111111111111 boom"),
    );
  });

  it("trims and collapses whitespace", () => {
    assert.equal(normalizeMessage("  a   b  "), "a b");
  });
});

describe("firstFrame", () => {
  it("parses Chromium stacks", () => {
    const stack = `Error: boom
    at doThing (https://app.example/app.js?v=1:10:20)
    at main (https://app.example/app.js:30:5)`;
    assert.equal(firstFrame(stack), "doThing (https://app.example/app.js)");
  });

  it("parses Firefox-style stacks", () => {
    const stack = `boom@https://app.example/app.js:10:20
main@https://app.example/app.js:30:5`;
    assert.equal(firstFrame(stack), "boom (https://app.example/app.js)");
  });

  it("returns empty for missing stack", () => {
    assert.equal(firstFrame(undefined), "");
    assert.equal(firstFrame(""), "");
  });
});

describe("fingerprintError", () => {
  it("groups messages that differ only by dynamic numbers", () => {
    const a = fingerprintError("js", "User 123 not found", "Error\n    at fn (file.js:1:1)");
    const b = fingerprintError("js", "User 456 not found", "Error\n    at fn (file.js:9:9)");
    assert.equal(a, b);
  });

  it("differs by kind", () => {
    const a = fingerprintError("js", "x", undefined);
    const b = fingerprintError("promise", "x", undefined);
    assert.notEqual(a, b);
  });

  it("returns a hex sha256", () => {
    assert.match(fingerprintError("manual", "hi", undefined), /^[0-9a-f]{64}$/);
  });
});

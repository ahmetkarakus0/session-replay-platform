import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { generatePublicKey } from "./key.js";

describe("generatePublicKey", () => {
  it("returns pk_ + 48 hex chars and never pk_dev_", () => {
    for (let i = 0; i < 20; i++) {
      const key = generatePublicKey();
      assert.match(key, /^pk_[0-9a-f]{48}$/);
      assert.equal(key.startsWith("pk_dev_"), false);
    }
  });
});

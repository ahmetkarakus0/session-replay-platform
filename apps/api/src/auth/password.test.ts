import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { hashPassword, verifyPassword } from "./password.js";

describe("password", () => {
  it("hashes and verifies with argon2id", async () => {
    const hashed = await hashPassword("correct-horse");
    assert.match(hashed, /^\$argon2id\$/);
    assert.equal(await verifyPassword(hashed, "correct-horse"), true);
    assert.equal(await verifyPassword(hashed, "wrong"), false);
  });

  it("returns false for invalid hash formats (seed placeholder)", async () => {
    assert.equal(await verifyPassword("!seed-no-login", "anything"), false);
  });
});

import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { normalizeOrigins } from "./origins.js";

describe("normalizeOrigins", () => {
  it("normalizes http/https, strips path/query, dedupes", () => {
    const res = normalizeOrigins([
      "https://example.com/path?q=1",
      "https://example.com",
      "http://localhost:8080/",
    ]);
    assert.deepEqual(res, {
      ok: true,
      origins: ["https://example.com", "http://localhost:8080"],
    });
  });

  it("rejects non-http schemes and invalid URLs", () => {
    assert.deepEqual(normalizeOrigins(["ftp://x"]), {
      ok: false,
      invalid: "ftp://x",
    });
    assert.deepEqual(normalizeOrigins(["not a url"]), {
      ok: false,
      invalid: "not a url",
    });
  });

  it("allows empty list", () => {
    assert.deepEqual(normalizeOrigins([]), { ok: true, origins: [] });
  });
});

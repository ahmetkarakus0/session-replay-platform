import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { readConfig } from "./config.js";

function fakeScript(attrs: {
  key?: string;
  endpoint?: string;
  src?: string;
}): HTMLScriptElement {
  const el = {
    getAttribute(name: string): string | null {
      if (name === "data-key") return attrs.key ?? null;
      if (name === "data-endpoint") return attrs.endpoint ?? null;
      return null;
    },
    src: attrs.src ?? "http://localhost:4000/sdk.js",
  };
  return el as HTMLScriptElement;
}

describe("readConfig", () => {
  it("reads data-key and data-endpoint", () => {
    const cfg = readConfig(
      fakeScript({
        key: "pk_dev",
        endpoint: "http://localhost:4000/ingest",
      }),
    );
    assert.deepEqual(cfg, {
      publicKey: "pk_dev",
      endpoint: "http://localhost:4000/ingest",
    });
  });

  it("derives endpoint from script.src origin", () => {
    const cfg = readConfig(
      fakeScript({
        key: "pk_dev",
        src: "https://cdn.example.com/static/sdk.js",
      }),
    );
    assert.deepEqual(cfg, {
      publicKey: "pk_dev",
      endpoint: "https://cdn.example.com/ingest",
    });
  });

  it("returns null when data-key is missing", () => {
    assert.equal(readConfig(fakeScript({ src: "http://x/sdk.js" })), null);
    assert.equal(readConfig(null), null);
  });
});

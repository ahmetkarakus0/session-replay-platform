import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { readConfig } from "./config.js";
import { RECORD_PRIVACY_OPTIONS } from "./privacy.js";

describe("RECORD_PRIVACY_OPTIONS", () => {
  it("keeps hard masking defaults", () => {
    assert.equal(RECORD_PRIVACY_OPTIONS.maskAllInputs, true);
    assert.equal(RECORD_PRIVACY_OPTIONS.maskInputOptions.password, true);
    assert.equal(RECORD_PRIVACY_OPTIONS.maskInputOptions.text, true);
    assert.equal(RECORD_PRIVACY_OPTIONS.maskInputOptions.email, true);
    assert.equal(RECORD_PRIVACY_OPTIONS.maskInputOptions.textarea, true);
    assert.equal(RECORD_PRIVACY_OPTIONS.blockSelector, "[data-no-record]");
    assert.equal(RECORD_PRIVACY_OPTIONS.maskTextSelector, "[data-mask]");
  });

  it("is a frozen-shape constant (no loosen knobs)", () => {
    const keys = Object.keys(RECORD_PRIVACY_OPTIONS).sort();
    assert.deepEqual(keys, [
      "blockSelector",
      "maskAllInputs",
      "maskInputOptions",
      "maskTextSelector",
    ]);
  });
});

describe("readConfig ignores masking disable attempts", () => {
  it("does not expose or honor data-mask-* disable attributes", () => {
    const el = {
      getAttribute(name: string): string | null {
        if (name === "data-key") return "pk_test";
        if (name === "data-endpoint") return "http://localhost:4000/ingest";
        if (name === "data-mask-all-inputs") return "false";
        if (name === "data-block-selector") return "";
        if (name === "data-mask-text-selector") return "";
        return null;
      },
      src: "http://localhost:4000/sdk.js",
    } as HTMLScriptElement;

    const cfg = readConfig(el);
    assert.deepEqual(cfg, {
      publicKey: "pk_test",
      endpoint: "http://localhost:4000/ingest",
    });
    // Privacy constant unchanged regardless of script attributes.
    assert.equal(RECORD_PRIVACY_OPTIONS.maskAllInputs, true);
    assert.equal(RECORD_PRIVACY_OPTIONS.blockSelector, "[data-no-record]");
  });
});

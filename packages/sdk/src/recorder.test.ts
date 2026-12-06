import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { RECORD_PRIVACY_OPTIONS } from "./privacy.js";
import { startRecorder, type RecordFn } from "./recorder.js";

describe("startRecorder", () => {
  it("passes RECORD_PRIVACY_OPTIONS to record", () => {
    const calls: unknown[] = [];
    const mockRecord = ((opts: unknown) => {
      calls.push(opts);
      return () => {};
    }) as RecordFn;
    mockRecord.addCustomEvent = () => {};

    startRecorder({
      onEvent: () => {},
      recordFn: mockRecord,
    });

    assert.equal(calls.length, 1);
    const passed = calls[0] as {
      maskAllInputs: boolean;
      maskInputOptions: Record<string, boolean>;
      blockSelector: string;
      maskTextSelector: string;
    };
    assert.equal(passed.maskAllInputs, RECORD_PRIVACY_OPTIONS.maskAllInputs);
    assert.equal(passed.blockSelector, RECORD_PRIVACY_OPTIONS.blockSelector);
    assert.equal(
      passed.maskTextSelector,
      RECORD_PRIVACY_OPTIONS.maskTextSelector,
    );
    assert.equal(passed.maskInputOptions.password, true);
    assert.equal(passed.maskInputOptions.text, true);
  });
});

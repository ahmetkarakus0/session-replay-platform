import { record } from "@rrweb/record";
import type { ReplayEvent } from "@errorreplay/shared";
import { RECORD_PRIVACY_OPTIONS } from "./privacy.js";

export type RecordFn = typeof record;

export interface RecorderOptions {
  onEvent: (event: ReplayEvent) => void;
  onError?: (err: unknown) => void;
  /** Injectable rrweb `record` for tests. */
  recordFn?: RecordFn;
}

export interface RecorderHandle {
  stop: () => void;
  /** rrweb timeline custom event; no-op if recording failed to start. */
  addCustomEvent: (tag: string, payload: unknown) => void;
}

/**
 * Start rrweb recording with privacy defaults (masked inputs, blockSelector).
 * Returns a stop handle; never throws — errors are swallowed via onError.
 */
export function startRecorder(opts: RecorderOptions): RecorderHandle {
  let stopFn: (() => void) | undefined;
  let active = false;
  const recordFn = opts.recordFn ?? record;

  try {
    const stop = recordFn({
      emit(event) {
        try {
          opts.onEvent(event as ReplayEvent);
        } catch (err) {
          opts.onError?.(err);
        }
      },
      maskAllInputs: RECORD_PRIVACY_OPTIONS.maskAllInputs,
      maskInputOptions: { ...RECORD_PRIVACY_OPTIONS.maskInputOptions },
      blockSelector: RECORD_PRIVACY_OPTIONS.blockSelector,
      maskTextSelector: RECORD_PRIVACY_OPTIONS.maskTextSelector,
      slimDOMOptions: "all",
      sampling: {
        mousemove: 100,
        scroll: 150,
        input: "last",
      },
    });
    stopFn = typeof stop === "function" ? stop : undefined;
    active = true;
  } catch (err) {
    opts.onError?.(err);
  }

  return {
    stop() {
      try {
        stopFn?.();
      } catch (err) {
        opts.onError?.(err);
      }
      active = false;
    },
    addCustomEvent(tag, payload) {
      if (!active) return;
      try {
        recordFn.addCustomEvent(tag, payload);
      } catch (err) {
        opts.onError?.(err);
      }
    },
  };
}

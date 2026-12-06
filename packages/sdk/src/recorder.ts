import { record } from "@rrweb/record";
import type { ReplayEvent } from "@errorreplay/shared";

export interface RecorderOptions {
  onEvent: (event: ReplayEvent) => void;
  onError?: (err: unknown) => void;
}

export interface RecorderHandle {
  stop: () => void;
}

/**
 * Start rrweb recording with privacy defaults (masked inputs, blockSelector).
 * Returns a stop handle; never throws — errors are swallowed via onError.
 */
export function startRecorder(opts: RecorderOptions): RecorderHandle {
  let stopFn: (() => void) | undefined;

  try {
    const stop = record({
      emit(event) {
        try {
          opts.onEvent(event as ReplayEvent);
        } catch (err) {
          opts.onError?.(err);
        }
      },
      maskAllInputs: true,
      blockSelector: "[data-no-record]",
      // Keep payload smaller; full fidelity for clicks/inputs still retained.
      slimDOMOptions: "all",
      sampling: {
        mousemove: 100,
        scroll: 150,
        input: "last",
      },
    });
    stopFn = typeof stop === "function" ? stop : undefined;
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
    },
  };
}

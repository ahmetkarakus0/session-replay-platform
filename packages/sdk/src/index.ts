import { readConfig } from "./config.js";
import { EventBuffer } from "./buffer.js";
import { startCapture, type CaptureHandle } from "./capture.js";
import { startRecorder, type RecorderHandle } from "./recorder.js";
import { SessionManager } from "./session.js";
import { Transport, USER_REF_MAX_LEN } from "./transport.js";

export interface ErrorReplayApi {
  identify: (userId: string) => void;
  captureException: (err: unknown, meta?: Record<string, unknown>) => void;
}

declare global {
  interface Window {
    ErrorReplay?: ErrorReplayApi;
    __ER_LOADED__?: boolean;
  }
}

let userRef: string | undefined;
let buffer: EventBuffer | undefined;
let transport: Transport | undefined;
let session: SessionManager | undefined;
let recorder: RecorderHandle | undefined;
let capture: CaptureHandle | undefined;
let started = false;

function debug(message: string, err?: unknown): void {
  try {
    if (err !== undefined) console.debug("[ErrorReplay]", message, err);
    else console.debug("[ErrorReplay]", message);
  } catch {
    /* ignore */
  }
}

function truncateUserRef(value: string): string {
  return value.length <= USER_REF_MAX_LEN ? value : value.slice(0, USER_REF_MAX_LEN);
}

/** Attach a user reference included on subsequent ingest envelopes. */
export function identify(userId: string): void {
  try {
    if (typeof userId !== "string" || !userId) return;
    userRef = truncateUserRef(userId);
  } catch (err) {
    debug("identify failed", err);
  }
}

/** Manually report an exception (`kind: "manual"`). */
export function captureException(
  err: unknown,
  meta?: Record<string, unknown>,
): void {
  try {
    if (capture) {
      capture.captureException(err, meta);
      return;
    }
    // SDK not fully started — still allow no-op safe call
  } catch (e) {
    debug("captureException failed", e);
  }
}

function onPageHide(): void {
  try {
    buffer?.flush({ preferBeacon: true });
  } catch (err) {
    debug("pagehide flush failed", err);
  }
}

function onVisibilityChange(): void {
  try {
    if (typeof document !== "undefined" && document.visibilityState === "hidden") {
      buffer?.flush({ preferBeacon: true });
    }
  } catch (err) {
    debug("visibility flush failed", err);
  }
}

function start(): void {
  if (started) return;
  if (typeof window !== "undefined" && window.__ER_LOADED__) {
    debug("already loaded; skipping duplicate init");
    return;
  }

  const config = readConfig();
  if (!config) {
    debug("missing data-key; SDK not started");
    return;
  }

  started = true;
  if (typeof window !== "undefined") {
    window.__ER_LOADED__ = true;
  }

  try {
    session = new SessionManager();
    transport = new Transport({
      endpoint: config.endpoint,
      publicKey: config.publicKey,
      session,
      getUserRef: () => userRef,
      onUnknownKey: () => {
        try {
          console.warn("[ErrorReplay] invalid public key; events will not be ingested");
        } catch {
          /* ignore */
        }
      },
      onPermanentFailure: (reason) => {
        debug(`batch dropped: ${reason}`);
      },
    });

    buffer = new EventBuffer({
      transport,
      onActivity: () => {
        session?.touch();
      },
    });

    recorder = startRecorder({
      onEvent: (event) => {
        buffer?.pushEvent(event);
      },
      onError: (err) => {
        debug("recorder error", err);
      },
    });

    capture = startCapture({
      pushError: (error) => {
        buffer?.pushError(error);
      },
      addCustomEvent: (tag, payload) => {
        recorder?.addCustomEvent(tag, payload);
      },
      scheduleFlush: () => {
        buffer?.scheduleErrorFlush();
      },
    });

    if (typeof document !== "undefined") {
      document.addEventListener("visibilitychange", onVisibilityChange);
    }
    if (typeof window !== "undefined") {
      window.addEventListener("pagehide", onPageHide);
    }
  } catch (err) {
    debug("start failed", err);
  }
}

function installGlobal(): void {
  if (typeof window === "undefined") return;
  const api: ErrorReplayApi = { identify, captureException };
  window.ErrorReplay = api;
}

installGlobal();
start();

export type { SdkConfig } from "./config.js";
export type { SessionState } from "./session.js";

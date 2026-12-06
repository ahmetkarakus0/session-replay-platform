import {
  CUSTOM_EVENT,
  LIMITS,
  type CapturedError,
  type ConsolePayload,
  type ErrorKind,
  type ErrorMarkerPayload,
} from "@errorreplay/shared";

export const ERROR_RATE_LIMIT_PER_MIN = 30;
export const ERROR_DEDUPE_WINDOW_MS = 1_000;
export const ERROR_FLUSH_DEBOUNCE_MS = 1_000;

export interface CaptureSink {
  pushError: (error: CapturedError) => void;
  addCustomEvent?: ((tag: string, payload: unknown) => void) | undefined;
  scheduleFlush?: (() => void) | undefined;
  now?: (() => number) | undefined;
  getUrl?: (() => string) | undefined;
}

export interface CaptureHandle {
  stop: () => void;
  /** Manual capture — also used by ErrorReplay.captureException. */
  captureException: (err: unknown, meta?: Record<string, unknown>) => void;
  /** Test/diagnostic: how many errors were accepted this minute window. */
  readonly acceptedInWindow: number;
}

/**
 * Circular-safe JSON stringify; falls back to String() on failure.
 * Truncates the result to `maxLen`.
 */
export function serializeArg(value: unknown, maxLen = 500): string {
  try {
    if (typeof value === "string") return truncate(value, maxLen);
    if (value instanceof Error) {
      return truncate(value.message || value.name || "Error", maxLen);
    }
    const seen = new WeakSet<object>();
    const json = JSON.stringify(value, (_key, v: unknown) => {
      if (typeof v === "object" && v !== null) {
        if (seen.has(v)) return "[Circular]";
        seen.add(v);
      }
      if (typeof v === "bigint") return v.toString();
      if (typeof v === "function") return `[Function ${v.name || "anonymous"}]`;
      return v;
    });
    if (typeof json === "string") return truncate(json, maxLen);
    return truncate(String(value), maxLen);
  } catch {
    try {
      return truncate(String(value), maxLen);
    } catch {
      return "[unserializable]";
    }
  }
}

export function truncate(value: string, max: number): string {
  return value.length <= max ? value : value.slice(0, max);
}

export function extractErrorParts(err: unknown): {
  message: string;
  stack?: string;
} {
  if (err instanceof Error) {
    const message = truncate(
      err.message || err.name || "Error",
      LIMITS.MAX_MESSAGE_LEN,
    );
    const out: { message: string; stack?: string } = { message };
    if (typeof err.stack === "string" && err.stack) {
      out.stack = truncate(err.stack, LIMITS.MAX_STACK_LEN);
    }
    return out;
  }
  return { message: truncate(serializeArg(err, LIMITS.MAX_MESSAGE_LEN), LIMITS.MAX_MESSAGE_LEN) };
}

function dedupeKey(kind: ErrorKind, message: string, stack: string | undefined): string {
  return `${kind}\n${message}\n${stack ?? ""}`;
}

/**
 * Install window/console error hooks and forward into the ingest buffer.
 * Host page handlers are preserved (addEventListener; console.error wraps original).
 */
export function startCapture(sink: CaptureSink): CaptureHandle {
  const now = sink.now ?? (() => Date.now());
  const getUrl =
    sink.getUrl ??
    (() => {
      try {
        return typeof location !== "undefined" ? location.href : "";
      } catch {
        return "";
      }
    });

  let reentering = false;
  let stopped = false;
  const recent = new Map<string, number>();
  const minuteBucket: number[] = [];
  let acceptedInWindow = 0;

  const onError = (event: ErrorEvent): void => {
    if (stopped || reentering) return;
    try {
      // Resource/load errors: target is the element, not the window.
      if (event.target && event.target !== window) return;
      const error = event.error;
      const parts =
        error instanceof Error
          ? extractErrorParts(error)
          : {
              message: truncate(
                event.message || "(no message)",
                LIMITS.MAX_MESSAGE_LEN,
              ),
            };
      const meta: Record<string, unknown> = {};
      if (event.filename) meta.filename = event.filename;
      if (event.lineno) meta.lineno = event.lineno;
      if (event.colno) meta.colno = event.colno;
      emit("js", parts.message, parts.stack, meta);
    } catch {
      /* swallow */
    }
  };

  const onRejection = (event: PromiseRejectionEvent): void => {
    if (stopped || reentering) return;
    try {
      const parts = extractErrorParts(event.reason);
      emit("promise", parts.message, parts.stack);
    } catch {
      /* swallow */
    }
  };

  const originalConsoleError = console.error.bind(console);
  const wrappedConsoleError = (...args: unknown[]): void => {
    originalConsoleError(...args);
    if (stopped || reentering) return;
    try {
      reentering = true;
      const serialized = args.map((a) => serializeArg(a));
      let stack: string | undefined;
      for (const a of args) {
        if (a instanceof Error && a.stack) {
          stack = truncate(a.stack, LIMITS.MAX_STACK_LEN);
          break;
        }
      }
      const message = truncate(
        serialized.join(" ") || "(no message)",
        LIMITS.MAX_MESSAGE_LEN,
      );
      emit("console", message, stack, { args: serialized });

      const consolePayload: ConsolePayload = {
        level: "error",
        args: serialized.slice(0, 10),
      };
      try {
        sink.addCustomEvent?.(CUSTOM_EVENT.CONSOLE, consolePayload);
      } catch {
        /* ignore marker failures */
      }
    } catch {
      /* swallow */
    } finally {
      reentering = false;
    }
  };

  function emit(
    kind: ErrorKind,
    message: string,
    stack: string | undefined,
    meta?: Record<string, unknown>,
  ): void {
    if (stopped) return;
    const t = now();
    prune(t);

    const key = dedupeKey(kind, message, stack);
    const last = recent.get(key);
    if (last !== undefined && t - last < ERROR_DEDUPE_WINDOW_MS) return;
    if (minuteBucket.length >= ERROR_RATE_LIMIT_PER_MIN) return;

    recent.set(key, t);
    minuteBucket.push(t);
    acceptedInWindow = minuteBucket.length;

    const captured: CapturedError = {
      kind,
      message: truncate(message, LIMITS.MAX_MESSAGE_LEN) || "(no message)",
      ts: t,
      url: truncate(getUrl(), 8_000),
    };
    if (stack) captured.stack = truncate(stack, LIMITS.MAX_STACK_LEN);
    if (meta && Object.keys(meta).length > 0) captured.meta = meta;

    try {
      sink.pushError(captured);
    } catch {
      /* ignore */
    }

    const marker: ErrorMarkerPayload = {
      kind,
      message: captured.message,
    };
    try {
      sink.addCustomEvent?.(CUSTOM_EVENT.ERROR, marker);
    } catch {
      /* ignore */
    }

    try {
      sink.scheduleFlush?.();
    } catch {
      /* ignore */
    }
  }

  function prune(t: number): void {
    for (const [k, ts] of recent) {
      if (t - ts > ERROR_DEDUPE_WINDOW_MS) recent.delete(k);
    }
    while (minuteBucket.length > 0 && t - (minuteBucket[0] ?? 0) > 60_000) {
      minuteBucket.shift();
    }
    acceptedInWindow = minuteBucket.length;
  }

  function captureException(err: unknown, meta?: Record<string, unknown>): void {
    if (stopped || reentering) return;
    try {
      reentering = true;
      const parts = extractErrorParts(err);
      emit("manual", parts.message, parts.stack, meta);
    } catch {
      /* swallow */
    } finally {
      reentering = false;
    }
  }

  if (typeof window !== "undefined") {
    window.addEventListener("error", onError);
    window.addEventListener("unhandledrejection", onRejection);
  }
  console.error = wrappedConsoleError;

  return {
    stop() {
      stopped = true;
      if (typeof window !== "undefined") {
        window.removeEventListener("error", onError);
        window.removeEventListener("unhandledrejection", onRejection);
      }
      if (console.error === wrappedConsoleError) {
        console.error = originalConsoleError;
      }
    },
    captureException,
    get acceptedInWindow() {
      return acceptedInWindow;
    },
  };
}

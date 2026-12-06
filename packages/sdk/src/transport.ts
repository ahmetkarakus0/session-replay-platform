import {
  LIMITS,
  PROTOCOL_VERSION,
  type CapturedError,
  type IngestRequest,
  type IngestResponse,
  type ReplayEvent,
  type SessionMeta,
} from "@errorreplay/shared";
import type { SessionManager } from "./session.js";

export const BEACON_MAX_BYTES = 60_000;
export const MAX_QUEUE_BYTES = 5_000_000;
export const MAX_RETRIES = 5;
export const URL_MAX_LEN = 8_000;
export const UA_MAX_LEN = 2_000;
export const USER_REF_MAX_LEN = 500;

const BACKOFF_MS = [1_000, 2_000, 4_000, 8_000, 16_000, 30_000] as const;

export interface TransportBatch {
  events: ReplayEvent[];
  errors: CapturedError[];
}

export interface TransportOptions {
  endpoint: string;
  publicKey: string;
  session: SessionManager;
  getUserRef?: () => string | undefined;
  fetchFn?: typeof fetch;
  sendBeaconFn?: (url: string, data: Blob) => boolean;
  schedule?: (fn: () => void, ms: number) => ReturnType<typeof setTimeout>;
  clearSchedule?: (id: ReturnType<typeof setTimeout>) => void;
  onPermanentFailure?: (reason: string) => void;
  /** Called once when the server rejects the public key. */
  onUnknownKey?: () => void;
}

interface QueuedItem {
  events: ReplayEvent[];
  errors: CapturedError[];
  /** Assigned on first send attempt; kept stable across retries. */
  seq?: number;
  body?: string;
  bytes: number;
  attempts: number;
}

export class Transport {
  private readonly endpoint: string;
  private readonly publicKey: string;
  private readonly session: SessionManager;
  private readonly getUserRef: () => string | undefined;
  private readonly fetchFn: typeof fetch;
  private readonly sendBeaconFn: ((url: string, data: Blob) => boolean) | null;
  private readonly schedule: (fn: () => void, ms: number) => ReturnType<typeof setTimeout>;
  private readonly clearSchedule: (id: ReturnType<typeof setTimeout>) => void;
  private readonly onPermanentFailure: ((reason: string) => void) | undefined;
  private readonly onUnknownKey: (() => void) | undefined;

  private queue: QueuedItem[] = [];
  private queueBytes = 0;
  private pumping = false;
  private retryTimer: ReturnType<typeof setTimeout> | null = null;
  private unknownKeyWarned = false;
  private lastRetryAfterMs: number | null = null;

  constructor(opts: TransportOptions) {
    this.endpoint = opts.endpoint;
    this.publicKey = opts.publicKey;
    this.session = opts.session;
    this.getUserRef = opts.getUserRef ?? (() => undefined);
    this.fetchFn =
      opts.fetchFn ??
      ((...args: Parameters<typeof fetch>) => fetch(...args));
    this.sendBeaconFn =
      opts.sendBeaconFn ??
      (typeof navigator !== "undefined" && typeof navigator.sendBeacon === "function"
        ? (url, data) => navigator.sendBeacon(url, data)
        : null);
    this.schedule = opts.schedule ?? ((fn, ms) => setTimeout(fn, ms));
    this.clearSchedule = opts.clearSchedule ?? ((id) => clearTimeout(id));
    this.onPermanentFailure = opts.onPermanentFailure;
    this.onUnknownKey = opts.onUnknownKey;
  }

  /** Enqueue event batches, splitting to respect event/body/beacon limits. */
  enqueue(batch: TransportBatch, opts?: { preferBeacon?: boolean }): void {
    const chunks = splitBatch(batch, {
      maxEvents: LIMITS.MAX_EVENTS_PER_BATCH,
      maxBodyBytes: LIMITS.MAX_BODY_BYTES,
      maxBeaconBytes: opts?.preferBeacon ? BEACON_MAX_BYTES : undefined,
      estimate: (events, errors) =>
        this.estimateBodyBytes(events, errors, this.session.seq),
    });

    for (const chunk of chunks) {
      const bytes = estimateJsonBytes(chunk.events) + estimateJsonBytes(chunk.errors);
      this.queue.push({
        events: chunk.events,
        errors: chunk.errors,
        bytes,
        attempts: 0,
      });
      this.queueBytes += bytes;
    }

    this.trimQueue();
    void this.pump({ preferBeacon: opts?.preferBeacon === true });
  }

  /** Flush the send loop (e.g. after page hide). */
  flush(opts?: { preferBeacon?: boolean }): void {
    void this.pump({ preferBeacon: opts?.preferBeacon === true });
  }

  get pendingCount(): number {
    return this.queue.length;
  }

  get pendingBytes(): number {
    return this.queueBytes;
  }

  private trimQueue(): void {
    while (this.queueBytes > MAX_QUEUE_BYTES && this.queue.length > 1) {
      const dropped = this.queue.shift();
      if (!dropped) break;
      this.queueBytes -= dropped.bytes;
      // Dropping an unacked seq-0 batch would strand the session — rotate.
      if (dropped.seq === 0 || (dropped.seq === undefined && !this.session.acked0)) {
        this.session.rotate();
        this.resetAssignedSeqs();
      }
    }
  }

  private resetAssignedSeqs(): void {
    for (const item of this.queue) {
      delete item.seq;
      delete item.body;
      item.attempts = 0;
    }
  }

  private estimateBodyBytes(
    events: ReplayEvent[],
    errors: CapturedError[],
    seq: number,
  ): number {
    return buildEnvelope({
      publicKey: this.publicKey,
      session: this.session,
      seq,
      events,
      errors,
      userRef: this.getUserRef(),
    }).length;
  }

  private async pump(opts?: { preferBeacon?: boolean }): Promise<void> {
    if (this.pumping) return;
    if (this.queue.length === 0) return;
    this.pumping = true;

    try {
      while (this.queue.length > 0) {
        const item = this.queue[0];
        if (!item) break;

        if (item.seq === undefined || item.body === undefined) {
          const seq = this.session.seq;
          item.seq = seq;
          item.body = buildEnvelope({
            publicKey: this.publicKey,
            session: this.session,
            seq,
            events: item.events,
            errors: item.errors,
            userRef: this.getUserRef(),
          });
          // Recompute bytes from actual body
          this.queueBytes -= item.bytes;
          item.bytes = item.body.length;
          this.queueBytes += item.bytes;
        }

        const preferBeacon = opts?.preferBeacon === true;
        let ok: "ok" | "retry" | "fatal";
        if (preferBeacon) {
          const beaconResult = this.sendViaBeacon(item.body);
          ok =
            beaconResult === "ok"
              ? "ok"
              : await this.sendViaFetch(item.body);
        } else {
          ok = await this.sendViaFetch(item.body);
        }

        if (ok === "ok") {
          this.session.ack(item.seq);
          this.queue.shift();
          this.queueBytes -= item.bytes;
          continue;
        }

        if (ok === "fatal") {
          this.queue.shift();
          this.queueBytes -= item.bytes;
          if (item.seq === 0 || !this.session.acked0) {
            this.session.rotate();
            this.resetAssignedSeqs();
          }
          this.onPermanentFailure?.("fatal response");
          continue;
        }

        // retryable failure
        item.attempts += 1;
        if (item.attempts >= MAX_RETRIES) {
          this.queue.shift();
          this.queueBytes -= item.bytes;
          if (item.seq === 0 || !this.session.acked0) {
            this.session.rotate();
            this.resetAssignedSeqs();
          }
          this.onPermanentFailure?.("max retries");
          continue;
        }

        const delay =
          BACKOFF_MS[Math.min(item.attempts - 1, BACKOFF_MS.length - 1)] ?? 30_000;
        await this.wait(delay);
        // loop retries same head item
      }
    } finally {
      this.pumping = false;
    }
  }

  private sendViaBeacon(body: string): "ok" | "retry" | "fatal" {
    if (!this.sendBeaconFn) return "retry";
    if (body.length > BEACON_MAX_BYTES) return "retry";
    try {
      const blob = new Blob([body], { type: "text/plain" });
      const sent = this.sendBeaconFn(this.endpoint, blob);
      // sendBeacon returns false if the browser refused the queue; treat as retry
      // via fetch path next time. True does not guarantee delivery — best effort.
      return sent ? "ok" : "retry";
    } catch {
      return "retry";
    }
  }

  private async sendViaFetch(body: string): Promise<"ok" | "retry" | "fatal"> {
    try {
      const res = await this.fetchFn(this.endpoint, {
        method: "POST",
        headers: { "Content-Type": "text/plain" },
        body,
        keepalive: true,
      });

      if (res.status === 413) return "fatal";

      let json: IngestResponse | null = null;
      try {
        json = (await res.json()) as IngestResponse;
      } catch {
        json = null;
      }

      if (res.ok && json && json.ok === true) return "ok";

      const code = json && json.ok === false ? json.code : undefined;
      if (code === "unknown_key") {
        if (!this.unknownKeyWarned) {
          this.unknownKeyWarned = true;
          this.onUnknownKey?.();
          try {
            console.debug("[ErrorReplay] unknown public key");
          } catch {
            /* ignore */
          }
        }
        return "fatal";
      }
      if (
        code === "bad_request" ||
        code === "unsupported_version" ||
        code === "origin_not_allowed" ||
        code === "payload_too_large" ||
        code === "quota_exceeded"
      ) {
        return "fatal";
      }

      // rate_limited / 5xx / network-ish → retry (honor Retry-After when present)
      if (res.status === 429 || res.status >= 500 || code === "rate_limited") {
        const retryAfterMs = parseRetryAfterMs(res.headers.get("Retry-After"));
        if (retryAfterMs !== null) {
          this.lastRetryAfterMs = retryAfterMs;
        }
        return "retry";
      }
      return "retry";
    } catch {
      return "retry";
    }
  }

  private wait(ms: number): Promise<void> {
    const delay = Math.max(ms, this.lastRetryAfterMs ?? 0);
    this.lastRetryAfterMs = null;
    return new Promise((resolve) => {
      this.retryTimer = this.schedule(() => {
        this.retryTimer = null;
        resolve();
      }, delay);
    });
  }
}

/** Parse Retry-After as seconds or HTTP-date → ms; null if missing/invalid. */
export function parseRetryAfterMs(
  value: string | null,
  now = Date.now(),
): number | null {
  if (value === null || value.trim() === "") return null;
  const asInt = Number(value);
  if (Number.isFinite(asInt) && asInt >= 0) {
    return Math.ceil(asInt * 1000);
  }
  const dateMs = Date.parse(value);
  if (!Number.isNaN(dateMs)) {
    return Math.max(0, dateMs - now);
  }
  return null;
}

export interface BuildEnvelopeArgs {
  publicKey: string;
  session: SessionManager;
  seq: number;
  events: ReplayEvent[];
  errors: CapturedError[];
  userRef?: string | undefined;
}

export function buildEnvelope(args: BuildEnvelopeArgs): string {
  const { publicKey, session, seq, events, errors } = args;
  const req: IngestRequest = {
    v: PROTOCOL_VERSION,
    publicKey,
    sessionId: session.id,
    seq,
    events,
    errors,
  };

  // seq === 0 always needs session meta (covers first send + retries before ack).
  if (seq === 0) {
    req.session = buildSessionMeta(session.startedAt);
  }

  const userRef = truncate(args.userRef, USER_REF_MAX_LEN);
  if (userRef) {
    req.userRef = userRef;
  }

  return JSON.stringify(req);
}

export function buildSessionMeta(startedAt: number): SessionMeta {
  let url = "";
  let userAgent = "";
  try {
    url = typeof location !== "undefined" ? location.href : "";
  } catch {
    url = "";
  }
  try {
    userAgent = typeof navigator !== "undefined" ? navigator.userAgent : "";
  } catch {
    userAgent = "";
  }
  return {
    startedAt,
    url: truncate(url, URL_MAX_LEN) || "unknown",
    userAgent: truncate(userAgent, UA_MAX_LEN),
  };
}

function truncate(value: string | undefined, max: number): string {
  if (!value) return "";
  return value.length <= max ? value : value.slice(0, max);
}

export interface SplitOptions {
  maxEvents: number;
  maxBodyBytes: number;
  maxBeaconBytes?: number | undefined;
  estimate: (events: ReplayEvent[], errors: CapturedError[]) => number;
}

/** Split a batch so each chunk fits event count and byte limits. */
export function splitBatch(
  batch: TransportBatch,
  opts: SplitOptions,
): TransportBatch[] {
  const maxBytes = Math.min(
    opts.maxBodyBytes,
    opts.maxBeaconBytes ?? opts.maxBodyBytes,
  );
  const result: TransportBatch[] = [];

  // Errors stay with the first event chunk (MVP: rare, small).
  let pendingErrors = batch.errors.slice(0, LIMITS.MAX_ERRORS_PER_BATCH);
  let chunk: ReplayEvent[] = [];

  const flushChunk = (): void => {
    if (chunk.length === 0 && pendingErrors.length === 0) return;
    result.push({ events: chunk, errors: pendingErrors });
    chunk = [];
    pendingErrors = [];
  };

  for (const event of batch.events) {
    const next = [...chunk, event];
    if (next.length > opts.maxEvents) {
      flushChunk();
      chunk = [event];
      continue;
    }
    const estimated = opts.estimate(next, pendingErrors);
    if (chunk.length > 0 && estimated > maxBytes) {
      flushChunk();
      chunk = [event];
      // Single event still too large — send alone (server may reject; better than stalling).
      continue;
    }
    chunk = next;
  }
  flushChunk();

  if (result.length === 0 && batch.errors.length > 0) {
    result.push({ events: [], errors: pendingErrors });
  }

  return result;
}

function estimateJsonBytes(value: unknown): number {
  try {
    return JSON.stringify(value)?.length ?? 0;
  } catch {
    return 0;
  }
}

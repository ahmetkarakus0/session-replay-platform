import { LIMITS, type CapturedError, type ReplayEvent } from "@errorreplay/shared";
import type { Transport, TransportBatch } from "./transport.js";

export const FLUSH_INTERVAL_MS = 5_000;
export const FLUSH_EVENT_THRESHOLD = 1_500;
export const FLUSH_SIZE_BYTES = 200_000;

export interface EventBufferOptions {
  transport: Transport;
  intervalMs?: number;
  eventThreshold?: number;
  sizeThreshold?: number;
  schedule?: (fn: () => void, ms: number) => ReturnType<typeof setTimeout>;
  clearSchedule?: (id: ReturnType<typeof setTimeout>) => void;
  onActivity?: () => void;
}

export class EventBuffer {
  private readonly transport: Transport;
  private readonly eventThreshold: number;
  private readonly sizeThreshold: number;
  private readonly schedule: (fn: () => void, ms: number) => ReturnType<typeof setTimeout>;
  private readonly clearSchedule: (id: ReturnType<typeof setTimeout>) => void;
  private readonly onActivity: (() => void) | undefined;
  private readonly intervalMs: number;

  private events: ReplayEvent[] = [];
  private errors: CapturedError[] = [];
  private estimatedBytes = 0;
  private timer: ReturnType<typeof setTimeout> | null = null;
  private stopped = false;

  constructor(opts: EventBufferOptions) {
    this.transport = opts.transport;
    this.eventThreshold = opts.eventThreshold ?? FLUSH_EVENT_THRESHOLD;
    this.sizeThreshold = opts.sizeThreshold ?? FLUSH_SIZE_BYTES;
    this.intervalMs = opts.intervalMs ?? FLUSH_INTERVAL_MS;
    this.schedule = opts.schedule ?? ((fn, ms) => setTimeout(fn, ms));
    this.clearSchedule = opts.clearSchedule ?? ((id) => clearTimeout(id));
    this.onActivity = opts.onActivity;
    this.armTimer();
  }

  pushEvent(event: ReplayEvent): void {
    if (this.stopped) return;
    this.onActivity?.();
    this.events.push(event);
    this.estimatedBytes += estimateEventBytes(event);

    if (
      this.events.length >= this.eventThreshold ||
      this.estimatedBytes >= this.sizeThreshold ||
      this.events.length >= LIMITS.MAX_EVENTS_PER_BATCH
    ) {
      this.flush();
    }
  }

  pushError(error: CapturedError): void {
    if (this.stopped) return;
    this.onActivity?.();
    if (this.errors.length >= LIMITS.MAX_ERRORS_PER_BATCH) {
      this.flush();
    }
    this.errors.push(error);
    this.estimatedBytes += estimateEventBytes(error);
    if (this.errors.length >= LIMITS.MAX_ERRORS_PER_BATCH) {
      this.flush();
    }
  }

  /** Drain buffer into transport. */
  flush(opts?: { preferBeacon?: boolean }): void {
    if (this.events.length === 0 && this.errors.length === 0) {
      this.transport.flush(opts);
      return;
    }

    const batch: TransportBatch = {
      events: this.events,
      errors: this.errors,
    };
    this.events = [];
    this.errors = [];
    this.estimatedBytes = 0;
    this.transport.enqueue(batch, opts);
    this.rearmTimer();
  }

  stop(): void {
    this.stopped = true;
    if (this.timer !== null) {
      this.clearSchedule(this.timer);
      this.timer = null;
    }
  }

  get size(): number {
    return this.events.length;
  }

  get byteSize(): number {
    return this.estimatedBytes;
  }

  private armTimer(): void {
    if (this.stopped) return;
    this.timer = this.schedule(() => {
      this.timer = null;
      this.flush();
      this.armTimer();
    }, this.intervalMs);
  }

  private rearmTimer(): void {
    if (this.timer !== null) {
      this.clearSchedule(this.timer);
      this.timer = null;
    }
    this.armTimer();
  }
}

function estimateEventBytes(value: unknown): number {
  try {
    return JSON.stringify(value)?.length ?? 64;
  } catch {
    return 64;
  }
}

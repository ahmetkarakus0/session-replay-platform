/**
 * In-process fixed-window rate limiter + failure counter.
 * Not shared across instances; resets on restart (MVP).
 */

export interface RateLimitResult {
  allowed: boolean;
  retryAfterSec: number;
}

interface WindowBucket {
  count: number;
  windowStart: number;
}

const DEFAULT_MAX_KEYS = 50_000;
const DEFAULT_SWEEP_MS = 60_000;

function sweepExpired(
  map: Map<string, WindowBucket>,
  windowMs: number,
  now: number,
): void {
  for (const [key, bucket] of map) {
    if (now - bucket.windowStart >= windowMs) {
      map.delete(key);
    }
  }
}

function evictOldest(map: Map<string, WindowBucket>): void {
  const first = map.keys().next();
  if (!first.done) {
    map.delete(first.value);
  }
}

function startSweep(
  map: Map<string, WindowBucket>,
  windowMs: number,
  sweepIntervalMs: number,
): ReturnType<typeof setInterval> | null {
  if (sweepIntervalMs <= 0) return null;
  const timer = setInterval(() => {
    sweepExpired(map, windowMs, Date.now());
  }, sweepIntervalMs);
  timer.unref?.();
  return timer;
}

export interface LimiterOpts {
  windowMs: number;
  maxHits: number;
  maxKeys?: number;
  sweepIntervalMs?: number;
}

/** Fixed-window counter: each `hit` increments; denies when count would exceed maxHits. */
export class FixedWindowLimiter {
  private readonly windowMs: number;
  private readonly maxHits: number;
  private readonly maxKeys: number;
  private readonly buckets = new Map<string, WindowBucket>();
  private readonly sweepTimer: ReturnType<typeof setInterval> | null;

  constructor(opts: LimiterOpts) {
    this.windowMs = opts.windowMs;
    this.maxHits = opts.maxHits;
    this.maxKeys = opts.maxKeys ?? DEFAULT_MAX_KEYS;
    this.sweepTimer = startSweep(
      this.buckets,
      this.windowMs,
      opts.sweepIntervalMs ?? DEFAULT_SWEEP_MS,
    );
  }

  hit(key: string, now = Date.now()): RateLimitResult {
    let bucket = this.buckets.get(key);
    if (!bucket || now - bucket.windowStart >= this.windowMs) {
      if (this.buckets.size >= this.maxKeys) {
        evictOldest(this.buckets);
      }
      bucket = { count: 0, windowStart: now };
      this.buckets.set(key, bucket);
    }

    if (bucket.count >= this.maxHits) {
      const retryAfterSec = Math.max(
        1,
        Math.ceil((bucket.windowStart + this.windowMs - now) / 1000),
      );
      return { allowed: false, retryAfterSec };
    }

    bucket.count += 1;
    return { allowed: true, retryAfterSec: 0 };
  }

  clear(key: string): void {
    this.buckets.delete(key);
  }

  /** Test helper — clears all buckets. */
  reset(): void {
    this.buckets.clear();
  }

  stop(): void {
    if (this.sweepTimer) clearInterval(this.sweepTimer);
  }
}

export interface FailureCounterOpts {
  windowMs: number;
  maxFailures: number;
  maxKeys?: number;
  sweepIntervalMs?: number;
}

/** Counts failures in a window; blocked once failures >= maxFailures. */
export class FailureCounter {
  private readonly windowMs: number;
  private readonly maxFailures: number;
  private readonly maxKeys: number;
  private readonly buckets = new Map<string, WindowBucket>();
  private readonly sweepTimer: ReturnType<typeof setInterval> | null;

  constructor(opts: FailureCounterOpts) {
    this.windowMs = opts.windowMs;
    this.maxFailures = opts.maxFailures;
    this.maxKeys = opts.maxKeys ?? DEFAULT_MAX_KEYS;
    this.sweepTimer = startSweep(
      this.buckets,
      this.windowMs,
      opts.sweepIntervalMs ?? DEFAULT_SWEEP_MS,
    );
  }

  isBlocked(key: string, now = Date.now()): boolean {
    const bucket = this.buckets.get(key);
    if (!bucket) return false;
    if (now - bucket.windowStart >= this.windowMs) {
      this.buckets.delete(key);
      return false;
    }
    return bucket.count >= this.maxFailures;
  }

  recordFailure(key: string, now = Date.now()): void {
    let bucket = this.buckets.get(key);
    if (!bucket || now - bucket.windowStart >= this.windowMs) {
      if (this.buckets.size >= this.maxKeys) {
        evictOldest(this.buckets);
      }
      this.buckets.set(key, { count: 1, windowStart: now });
      return;
    }
    bucket.count += 1;
  }

  clear(key: string): void {
    this.buckets.delete(key);
  }

  reset(): void {
    this.buckets.clear();
  }

  stop(): void {
    if (this.sweepTimer) clearInterval(this.sweepTimer);
  }
}

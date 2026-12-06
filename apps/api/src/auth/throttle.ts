/**
 * In-process login failure throttle.
 * Keyed by `ip + email`. Not shared across instances; resets on restart (MVP).
 */
const WINDOW_MS = 15 * 60 * 1000;
const MAX_FAILURES = 5;

type Bucket = { failures: number; windowStart: number };

const buckets = new Map<string, Bucket>();

export function throttleKey(ip: string, email: string): string {
  return `${ip}\0${email}`;
}

export function isThrottled(key: string, now = Date.now()): boolean {
  const b = buckets.get(key);
  if (!b) return false;
  if (now - b.windowStart >= WINDOW_MS) {
    buckets.delete(key);
    return false;
  }
  return b.failures >= MAX_FAILURES;
}

export function recordFailure(key: string, now = Date.now()): void {
  const b = buckets.get(key);
  if (!b || now - b.windowStart >= WINDOW_MS) {
    buckets.set(key, { failures: 1, windowStart: now });
    return;
  }
  b.failures += 1;
}

export function clearFailures(key: string): void {
  buckets.delete(key);
}

/** Test helper — clears all buckets. */
export function _resetThrottleForTests(): void {
  buckets.clear();
}

export const THROTTLE = {
  WINDOW_MS,
  MAX_FAILURES,
} as const;

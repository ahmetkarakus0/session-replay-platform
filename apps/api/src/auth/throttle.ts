import { FailureCounter } from "../rate-limit/limiter.js";

/**
 * In-process login failure throttle.
 * Keyed by `ip + email`. Not shared across instances; resets on restart (MVP).
 */
const WINDOW_MS = 15 * 60 * 1000;
const MAX_FAILURES = 5;

const counter = new FailureCounter({
  windowMs: WINDOW_MS,
  maxFailures: MAX_FAILURES,
});

export function throttleKey(ip: string, email: string): string {
  return `${ip}\0${email}`;
}

export function isThrottled(key: string, now = Date.now()): boolean {
  return counter.isBlocked(key, now);
}

export function recordFailure(key: string, now = Date.now()): void {
  counter.recordFailure(key, now);
}

export function clearFailures(key: string): void {
  counter.clear(key);
}

/** Test helper — clears all buckets. */
export function _resetThrottleForTests(): void {
  counter.reset();
}

export const THROTTLE = {
  WINDOW_MS,
  MAX_FAILURES,
} as const;

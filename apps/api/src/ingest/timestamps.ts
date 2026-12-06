/** Upper bound ~ year 2100 — keeps values inside safe integer / timestamptz range. */
export const MAX_SAFE_EPOCH_MS = 4_102_444_800_000;

/** Reject non-safe / non-positive epoch ms (integrity, not clock-skew policy). */
export function isValidEpochMs(ts: number): boolean {
  return (
    Number.isSafeInteger(ts) && ts > 0 && ts < MAX_SAFE_EPOCH_MS
  );
}

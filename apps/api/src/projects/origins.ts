export type NormalizeOriginsResult =
  | { ok: true; origins: string[] }
  | { ok: false; invalid: string };

const MAX_ORIGINS = 20;

/**
 * Normalize each origin via `new URL(x).origin` (http/https only),
 * dedupe, cap at 20. Empty list is valid.
 */
export function normalizeOrigins(
  raw: string[],
): NormalizeOriginsResult {
  if (raw.length > MAX_ORIGINS) {
    return { ok: false, invalid: raw[MAX_ORIGINS]! };
  }

  const seen = new Set<string>();
  const origins: string[] = [];

  for (const value of raw) {
    let origin: string;
    try {
      const u = new URL(value);
      if (u.protocol !== "http:" && u.protocol !== "https:") {
        return { ok: false, invalid: value };
      }
      origin = u.origin;
    } catch {
      return { ok: false, invalid: value };
    }
    if (!seen.has(origin)) {
      seen.add(origin);
      origins.push(origin);
    }
  }

  return { ok: true, origins };
}

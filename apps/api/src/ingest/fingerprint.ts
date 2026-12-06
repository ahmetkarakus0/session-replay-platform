import { createHash } from "node:crypto";
import type { ErrorKind } from "@errorreplay/shared";

const UUID_RE =
  /\b[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}\b/gi;
const DIGITS_RE = /\d+/g;
const WS_RE = /\s+/g;

/** Normalize message so dynamic ids/numbers collapse into the same group. */
export function normalizeMessage(message: string): string {
  return message
    .replace(UUID_RE, "#")
    .replace(DIGITS_RE, "#")
    .replace(WS_RE, " ")
    .trim();
}

/**
 * Extract a stable first frame: function + file path without line/col or query/hash.
 * Supports Chromium (`at fn (file:line:col)`) and Firefox/Safari (`fn@file:line:col`).
 */
export function firstFrame(stack: string | undefined): string {
  if (!stack) return "";

  const lines = stack.split("\n").map((l) => l.trim()).filter(Boolean);
  for (const line of lines) {
    // Skip the error message line (no "at " / "@")
    const chrome = /^at\s+(.+)$/i.exec(line);
    if (chrome?.[1]) {
      return cleanFrame(chrome[1]);
    }
    const gecko = /^([^@]+)@(.+)$/.exec(line);
    if (gecko?.[1] !== undefined && gecko[2] !== undefined) {
      return cleanFrame(`${gecko[1].trim()} (${gecko[2].trim()})`);
    }
  }
  return "";
}

function cleanFrame(frame: string): string {
  // Drop :line:col at end of paths (inside parens or bare)
  let cleaned = frame.replace(/:\d+:\d+(?=\)?$)/g, "");
  cleaned = cleaned.replace(/:\d+(?=\)?$)/g, "");

  // Strip query/hash from URLs/paths inside the frame
  cleaned = cleaned.replace(/(https?:\/\/[^\s)]+|[./][^\s)]+)/g, (url) => {
    const noHash = url.split("#")[0] ?? url;
    const noQuery = noHash.split("?")[0] ?? noHash;
    return noQuery;
  });

  return cleaned.replace(WS_RE, " ").trim();
}

/** Server-side fingerprint — never trust a client-supplied group key. */
export function fingerprintError(
  kind: ErrorKind,
  message: string,
  stack: string | undefined,
): string {
  const payload = `${kind}\n${normalizeMessage(message)}\n${firstFrame(stack)}`;
  return createHash("sha256").update(payload, "utf8").digest("hex");
}

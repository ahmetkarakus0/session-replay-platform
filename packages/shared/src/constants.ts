export const PROTOCOL_VERSION = 1 as const;

export const LIMITS = {
  MAX_BODY_BYTES: 1_000_000, // tek ingest isteği
  MAX_EVENTS_PER_BATCH: 2_000,
  MAX_ERRORS_PER_BATCH: 20,
  MAX_MESSAGE_LEN: 2_000,
  MAX_STACK_LEN: 10_000,
} as const;

/** rrweb custom event tag'leri (timeline işaretleri için) */
export const CUSTOM_EVENT = {
  ERROR: "er:error",
  CONSOLE: "er:console",
} as const;

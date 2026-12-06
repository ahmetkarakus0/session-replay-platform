import { LIMITS, PROTOCOL_VERSION } from "@errorreplay/shared";
import type {
  CapturedError,
  IngestRequest,
  ReplayEvent,
  SessionMeta,
} from "@errorreplay/shared";
import { z } from "zod";
import { isValidEpochMs } from "./timestamps.js";

const META_MAX_JSON_BYTES = 4_096;

/** Default matches config; route may pass a tighter max via factory. */
export const DEFAULT_MAX_CHUNKS_PER_SESSION = 5_000;

function epochMsField(field: string) {
  return z
    .number()
    .refine(isValidEpochMs, { message: `${field} must be a safe positive epoch ms` });
}

/** rrweb events are opaque here; we only need timestamp for chunk bounds. */
const replayEventSchema: z.ZodType<ReplayEvent> = z
  .object({
    type: z.number(),
    timestamp: epochMsField("timestamp"),
    data: z.unknown(),
  })
  .passthrough() as z.ZodType<ReplayEvent>;

const sessionMetaSchema: z.ZodType<SessionMeta> = z.object({
  startedAt: epochMsField("startedAt"),
  url: z.string().min(1).max(8_000),
  userAgent: z.string().max(2_000),
});

const capturedErrorSchema: z.ZodType<CapturedError> = z
  .object({
    kind: z.enum(["js", "promise", "console", "manual"]),
    message: z.string().max(LIMITS.MAX_MESSAGE_LEN),
    stack: z.string().max(LIMITS.MAX_STACK_LEN).optional(),
    ts: epochMsField("ts"),
    url: z.string().max(8_000),
    meta: z.record(z.string(), z.unknown()).optional(),
  })
  .superRefine((val, ctx) => {
    if (val.meta === undefined) return;
    try {
      const size = JSON.stringify(val.meta).length;
      if (size > META_MAX_JSON_BYTES) {
        ctx.addIssue({
          code: "custom",
          message: `meta JSON exceeds ${META_MAX_JSON_BYTES} bytes`,
          path: ["meta"],
        });
      }
    } catch {
      ctx.addIssue({
        code: "custom",
        message: "meta is not JSON-serializable",
        path: ["meta"],
      });
    }
  }) as z.ZodType<CapturedError>;

export function createIngestRequestSchema(
  maxChunksPerSession = DEFAULT_MAX_CHUNKS_PER_SESSION,
): z.ZodType<IngestRequest> {
  /**
   * Zod lives in the API only; cast keeps parity with shared IngestRequest under
   * exactOptionalPropertyTypes (zod optional ≠ exact optional).
   */
  return z
    .object({
      v: z.literal(PROTOCOL_VERSION),
      publicKey: z.string().min(1).max(200),
      sessionId: z.uuid(),
      seq: z.int().nonnegative().max(maxChunksPerSession),
      session: sessionMetaSchema.optional(),
      userRef: z.string().max(500).optional(),
      events: z.array(replayEventSchema).max(LIMITS.MAX_EVENTS_PER_BATCH),
      errors: z.array(capturedErrorSchema).max(LIMITS.MAX_ERRORS_PER_BATCH),
    })
    .superRefine((val, ctx) => {
      if (val.seq === 0 && val.session === undefined) {
        ctx.addIssue({
          code: "custom",
          message: "session is required when seq === 0",
          path: ["session"],
        });
      }
    }) as z.ZodType<IngestRequest>;
}

/** Default schema (max chunks = 5000). Prefer createIngestRequestSchema in routes. */
export const ingestRequestSchema = createIngestRequestSchema();

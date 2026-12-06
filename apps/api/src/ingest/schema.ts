import { LIMITS, PROTOCOL_VERSION } from "@errorreplay/shared";
import type {
  CapturedError,
  IngestRequest,
  ReplayEvent,
  SessionMeta,
} from "@errorreplay/shared";
import { z } from "zod";

const META_MAX_JSON_BYTES = 4_096;

/** rrweb events are opaque here; we only need timestamp for chunk bounds. */
const replayEventSchema: z.ZodType<ReplayEvent> = z
  .object({
    type: z.number(),
    timestamp: z.number().finite(),
    data: z.unknown(),
  })
  .passthrough() as z.ZodType<ReplayEvent>;

const sessionMetaSchema: z.ZodType<SessionMeta> = z.object({
  startedAt: z.number().finite(),
  url: z.string().min(1).max(8_000),
  userAgent: z.string().max(2_000),
});

const capturedErrorSchema: z.ZodType<CapturedError> = z
  .object({
    kind: z.enum(["js", "promise", "console", "manual"]),
    message: z.string().max(LIMITS.MAX_MESSAGE_LEN),
    stack: z.string().max(LIMITS.MAX_STACK_LEN).optional(),
    ts: z.number().finite(),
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

/**
 * Zod lives in the API only; cast keeps parity with shared IngestRequest under
 * exactOptionalPropertyTypes (zod optional ≠ exact optional).
 */
export const ingestRequestSchema: z.ZodType<IngestRequest> = z
  .object({
    v: z.literal(PROTOCOL_VERSION),
    publicKey: z.string().min(1).max(200),
    sessionId: z.uuid(),
    seq: z.int().nonnegative(),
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

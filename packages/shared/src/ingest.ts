import type { ErrorKind, ReplayEvent } from "./events.js";

/** Sadece `seq === 0` batch'inde zorunlu */
export interface SessionMeta {
  startedAt: number; // epoch ms
  url: string;
  userAgent: string;
}

export interface CapturedError {
  kind: ErrorKind;
  message: string;
  stack?: string;
  ts: number; // epoch ms
  url: string;
  meta?: Record<string, unknown>;
}

export interface IngestRequest {
  v: 1; // PROTOCOL_VERSION
  publicKey: string; // body'de (sendBeacon header gönderemez)
  sessionId: string; // uuid
  seq: number; // 0'dan artan chunk numarası
  session?: SessionMeta;
  userRef?: string; // identify() ile gelen
  events: ReplayEvent[];
  errors: CapturedError[];
}

export type IngestErrorCode =
  | "bad_request"
  | "unknown_key"
  | "origin_not_allowed"
  | "payload_too_large"
  | "rate_limited"
  | "quota_exceeded"
  | "unsupported_version";

export type IngestResponse =
  | { ok: true }
  | { ok: false; code: IngestErrorCode };

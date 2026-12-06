import type { ErrorKind, ReplayEvent } from "./events.js";

export interface Me {
  id: string;
  email: string;
}

export interface ProjectDTO {
  id: string;
  name: string;
  publicKey: string;
  allowedOrigins: string[];
}

export interface ErrorGroupListItem {
  id: string;
  message: string;
  kind: ErrorKind;
  count: number;
  firstSeen: string; // ISO string
  lastSeen: string; // ISO string
}

export interface ErrorOccurrenceDTO {
  id: number;
  sessionId: string | null;
  occurredAt: string;
  offsetMs: number | null;
  message: string;
  stack?: string;
  url?: string;
}

export interface ErrorGroupDetail extends ErrorGroupListItem {
  occurrences: ErrorOccurrenceDTO[];
}

export interface SessionListItem {
  id: string;
  startedAt: string;
  url?: string;
  userRef?: string;
  hasError: boolean;
  errorCount: number;
}

/** API chunk'ları açıp birleştirir */
export interface SessionEventsResponse {
  events: ReplayEvent[];
}

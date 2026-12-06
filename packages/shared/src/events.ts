import type { eventWithTime } from "@rrweb/types";

/** rrweb'in kendi tipi; kopyalamıyoruz */
export type ReplayEvent = eventWithTime;

export type ErrorKind = "js" | "promise" | "console" | "manual";

/** rrweb custom event (type 5) data'sı — `CUSTOM_EVENT.ERROR` */
export interface ErrorMarkerPayload {
  kind: ErrorKind;
  message: string;
}

/** rrweb custom event (type 5) data'sı — `CUSTOM_EVENT.CONSOLE` */
export interface ConsolePayload {
  level: "error" | "warn";
  args: string[]; // SDK serialize eder, kısaltır
}

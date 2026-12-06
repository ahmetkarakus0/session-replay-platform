import {
  CUSTOM_EVENT,
  type ConsolePayload,
  type ErrorKind,
  type ErrorMarkerPayload,
  type ReplayEvent,
} from "@/lib/shared";

export type ReplayMarker = {
  key: string;
  tag: typeof CUSTOM_EVENT.ERROR | typeof CUSTOM_EVENT.CONSOLE;
  kind: ErrorKind | "console-error";
  offsetMs: number;
  label: string;
};

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === "object" && v !== null;
}

export function extractMarkers(events: ReplayEvent[]): ReplayMarker[] {
  const base = events[0]?.timestamp ?? 0;
  const out: ReplayMarker[] = [];

  events.forEach((ev, i) => {
    if (ev.type !== 5 || !isRecord(ev.data)) return;
    const tag = ev.data.tag;
    if (tag !== CUSTOM_EVENT.ERROR && tag !== CUSTOM_EVENT.CONSOLE) return;

    const payload = ev.data.payload;
    if (tag === CUSTOM_EVENT.ERROR && isRecord(payload)) {
      const p = payload as unknown as ErrorMarkerPayload;
      out.push({
        key: `${i}-${ev.timestamp}`,
        tag,
        kind: p.kind ?? "js",
        offsetMs: Math.max(0, ev.timestamp - base),
        label: p.message ?? "(no message)",
      });
      return;
    }

    if (tag === CUSTOM_EVENT.CONSOLE && isRecord(payload)) {
      const p = payload as unknown as ConsolePayload;
      out.push({
        key: `${i}-${ev.timestamp}`,
        tag,
        kind: "console-error",
        offsetMs: Math.max(0, ev.timestamp - base),
        label: (p.args ?? []).join(" ") || "(empty)",
      });
    }
  });

  return out;
}

export function hasPlayableRecording(events: ReplayEvent[]): boolean {
  if (events.length < 2) return false;
  return events.some((ev) => ev.type === 2);
}

export function formatOffset(ms: number): string {
  const totalSec = Math.floor(ms / 1000);
  const m = Math.floor(totalSec / 60);
  const s = totalSec % 60;
  return `${m}:${String(s).padStart(2, "0")}`;
}

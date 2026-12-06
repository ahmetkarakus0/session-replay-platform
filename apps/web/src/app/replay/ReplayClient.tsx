"use client";

import {
  useCallback,
  useEffect,
  useMemo,
  useState,
  type FormEvent,
} from "react";
import { useRouter, useSearchParams } from "next/navigation";
import {
  CUSTOM_EVENT,
  type ConsolePayload,
  type ErrorMarkerPayload,
  type ReplayEvent,
  type SessionEventsResponse,
} from "@/lib/shared";
import { ReplayPlayer, type ReplayPlayerHandle } from "./ReplayPlayer";

type LoadState =
  | { status: "loading" }
  | { status: "error"; message: string }
  | { status: "ready"; events: ReplayEvent[] };

type Marker = {
  key: string;
  tag: typeof CUSTOM_EVENT.ERROR | typeof CUSTOM_EVENT.CONSOLE;
  offsetMs: number;
  label: string;
};

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === "object" && v !== null;
}

function extractMarkers(events: ReplayEvent[]): Marker[] {
  const base = events[0]?.timestamp ?? 0;
  const out: Marker[] = [];

  events.forEach((ev, i) => {
    if (ev.type !== 5 || !isRecord(ev.data)) return;
    const tag = ev.data.tag;
    if (tag !== CUSTOM_EVENT.ERROR && tag !== CUSTOM_EVENT.CONSOLE) return;

    const payload = ev.data.payload;
    let label: string;
    if (tag === CUSTOM_EVENT.ERROR && isRecord(payload)) {
      const p = payload as unknown as ErrorMarkerPayload;
      label = `${p.kind ?? "error"}: ${p.message ?? "(no message)"}`;
    } else if (tag === CUSTOM_EVENT.CONSOLE && isRecord(payload)) {
      const p = payload as unknown as ConsolePayload;
      label = `${p.level ?? "console"}: ${(p.args ?? []).join(" ")}`;
    } else {
      label = String(tag);
    }

    out.push({
      key: `${i}-${ev.timestamp}`,
      tag,
      offsetMs: Math.max(0, ev.timestamp - base),
      label,
    });
  });

  return out;
}

function hasPlayableRecording(events: ReplayEvent[]): boolean {
  if (events.length < 2) return false;
  return events.some((ev) => ev.type === 2);
}

function formatOffset(ms: number): string {
  const totalSec = Math.floor(ms / 1000);
  const m = Math.floor(totalSec / 60);
  const s = totalSec % 60;
  return `${m}:${String(s).padStart(2, "0")}`;
}

export function ReplayClient() {
  const searchParams = useSearchParams();
  const router = useRouter();
  const sessionId = (searchParams.get("session") ?? "").trim();

  const [draft, setDraft] = useState(sessionId);
  const [prevSessionId, setPrevSessionId] = useState(sessionId);
  if (sessionId !== prevSessionId) {
    setPrevSessionId(sessionId);
    setDraft(sessionId);
  }

  const [fetched, setFetched] = useState<{
    id: string;
    state: LoadState;
  } | null>(null);
  const [player, setPlayer] = useState<ReplayPlayerHandle | null>(null);
  const [playerSessionId, setPlayerSessionId] = useState<string | null>(null);

  const viewState = useMemo((): "idle" | LoadState => {
    if (!sessionId) return "idle";
    if (!UUID_RE.test(sessionId)) {
      return {
        status: "error",
        message: "Geçersiz session id (UUID bekleniyor).",
      };
    }
    if (fetched?.id === sessionId) return fetched.state;
    return { status: "loading" };
  }, [sessionId, fetched]);

  const activePlayer =
    playerSessionId === sessionId && viewState !== "idle" && viewState.status === "ready"
      ? player
      : null;

  useEffect(() => {
    if (!sessionId || !UUID_RE.test(sessionId)) {
      return;
    }

    const ac = new AbortController();

    void (async () => {
      try {
        const res = await fetch(`/api/replay/${encodeURIComponent(sessionId)}`, {
          signal: ac.signal,
          cache: "no-store",
        });

        if (ac.signal.aborted) return;

        if (res.status === 404) {
          setFetched({
            id: sessionId,
            state: { status: "error", message: "Session bulunamadı." },
          });
          return;
        }
        if (res.status === 400) {
          setFetched({
            id: sessionId,
            state: {
              status: "error",
              message: "Geçersiz session id (UUID bekleniyor).",
            },
          });
          return;
        }
        if (res.status === 502) {
          setFetched({
            id: sessionId,
            state: {
              status: "error",
              message: "API'ye ulaşılamadı (502). API çalışıyor mu?",
            },
          });
          return;
        }
        if (!res.ok) {
          setFetched({
            id: sessionId,
            state: {
              status: "error",
              message: `Yükleme başarısız (HTTP ${res.status}).`,
            },
          });
          return;
        }

        const data = (await res.json()) as SessionEventsResponse;
        if (ac.signal.aborted) return;

        const events = data.events ?? [];
        if (!hasPlayableRecording(events)) {
          setFetched({
            id: sessionId,
            state: {
              status: "error",
              message:
                "Kayıt oynatılamıyor: en az 2 event ve bir full snapshot gerekli.",
            },
          });
          return;
        }
        setFetched({
          id: sessionId,
          state: { status: "ready", events },
        });
      } catch (err) {
        if (ac.signal.aborted) return;
        setFetched({
          id: sessionId,
          state: {
            status: "error",
            message:
              err instanceof Error
                ? err.message
                : "Beklenmeyen bir hata oluştu.",
          },
        });
      }
    })();

    return () => ac.abort();
  }, [sessionId]);

  const markers = useMemo(
    () =>
      viewState !== "idle" && viewState.status === "ready"
        ? extractMarkers(viewState.events)
        : [],
    [viewState],
  );

  const onReady = useCallback(
    (handle: ReplayPlayerHandle) => {
      setPlayer(handle);
      setPlayerSessionId(sessionId);
    },
    [sessionId],
  );

  function submit(e: FormEvent) {
    e.preventDefault();
    const id = draft.trim();
    const params = new URLSearchParams(searchParams.toString());
    if (id) params.set("session", id);
    else params.delete("session");
    const qs = params.toString();
    router.replace(qs ? `/replay?${qs}` : "/replay");
  }

  function jumpTo(offsetMs: number) {
    if (!activePlayer) return;
    const target = Math.max(0, offsetMs - 10_000);
    activePlayer.goto(target, true);
  }

  return (
    <div className="mx-auto flex w-full max-w-5xl flex-col gap-6 px-4 py-8">
      <header className="flex flex-col gap-2">
        <h1 className="text-2xl font-semibold tracking-tight text-zinc-900">
          Session replay
        </h1>
        <p className="text-sm text-zinc-600">
          Session id girerek kaydı izle. Hata işaretlerine ~10 sn öncesinden
          atla.
        </p>
      </header>

      <form onSubmit={submit} className="flex flex-wrap items-end gap-3">
        <label className="flex min-w-[16rem] flex-1 flex-col gap-1 text-sm">
          <span className="font-medium text-zinc-700">Session id</span>
          <input
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            placeholder="550e8400-e29b-41d4-a716-446655440000"
            className="rounded border border-zinc-300 px-3 py-2 font-mono text-sm outline-none focus:border-zinc-500"
            spellCheck={false}
            autoComplete="off"
          />
        </label>
        <button
          type="submit"
          className="rounded bg-zinc-900 px-4 py-2 text-sm font-medium text-white hover:bg-zinc-700"
        >
          Yükle
        </button>
      </form>

      {viewState === "idle" && (
        <p className="text-sm text-zinc-500">Bir session id girerek başla.</p>
      )}
      {viewState !== "idle" && viewState.status === "loading" && (
        <p className="text-sm text-zinc-500">Yükleniyor…</p>
      )}
      {viewState !== "idle" && viewState.status === "error" && (
        <p className="rounded border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-800">
          {viewState.message}
        </p>
      )}

      {viewState !== "idle" && viewState.status === "ready" && (
        <div className="flex flex-col gap-4 lg:flex-row">
          <div className="min-w-0 flex-1 overflow-hidden rounded border border-zinc-200 bg-zinc-50 p-2">
            <ReplayPlayer events={viewState.events} onReady={onReady} />
          </div>

          <aside className="w-full shrink-0 lg:w-72">
            <h2 className="mb-2 text-sm font-semibold text-zinc-800">
              Markers ({markers.length})
            </h2>
            {markers.length === 0 ? (
              <p className="text-sm text-zinc-500">
                er:error / er:console işareti yok.
              </p>
            ) : (
              <ul className="flex max-h-[28rem] flex-col gap-2 overflow-y-auto">
                {markers.map((m) => (
                  <li
                    key={m.key}
                    className="rounded border border-zinc-200 bg-white p-2 text-sm"
                  >
                    <div className="mb-1 flex items-center justify-between gap-2">
                      <span className="font-mono text-xs text-zinc-500">
                        {formatOffset(m.offsetMs)} · {m.tag}
                      </span>
                      <button
                        type="button"
                        onClick={() => jumpTo(m.offsetMs)}
                        className="rounded bg-zinc-100 px-2 py-0.5 text-xs font-medium text-zinc-800 hover:bg-zinc-200"
                      >
                        Atla
                      </button>
                    </div>
                    <p className="break-words text-zinc-800">{m.label}</p>
                  </li>
                ))}
              </ul>
            )}
          </aside>
        </div>
      )}
    </div>
  );
}

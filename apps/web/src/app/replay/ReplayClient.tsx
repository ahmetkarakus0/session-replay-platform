"use client";

import {
  useCallback,
  useEffect,
  useMemo,
  useState,
  type FormEvent,
} from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { CUSTOM_EVENT, type SessionEventsResponse } from "@/lib/shared";
import { ConsolePanel } from "./ConsolePanel";
import {
  extractMarkers,
  hasPlayableRecording,
} from "./markers";
import { ReplayPlayer, type ReplayPlayerHandle } from "./ReplayPlayer";

type LoadState =
  | { status: "loading" }
  | { status: "error"; message: string }
  | { status: "ready"; events: import("@/lib/shared").ReplayEvent[] };

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function parseJumpTarget(
  tParam: string | null,
  events: import("@/lib/shared").ReplayEvent[],
  markers: ReturnType<typeof extractMarkers>,
): number {
  const base = events[0]?.timestamp ?? 0;
  const tMs = tParam ? Number(tParam) : NaN;
  if (Number.isFinite(tMs)) {
    return Math.max(0, tMs - base - 10_000);
  }
  const firstError = markers.find((m) => m.tag === CUSTOM_EVENT.ERROR);
  if (firstError) {
    return Math.max(0, firstError.offsetMs - 10_000);
  }
  return 0;
}

export function ReplayClient() {
  const searchParams = useSearchParams();
  const router = useRouter();
  const sessionId = (searchParams.get("session") ?? "").trim();
  const tParam = searchParams.get("t");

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
  const [currentTimeMs, setCurrentTimeMs] = useState(0);

  const viewState = useMemo((): "idle" | LoadState => {
    if (!sessionId) return "idle";
    if (!UUID_RE.test(sessionId)) {
      return {
        status: "error",
        message: "Invalid session id (UUID expected).",
      };
    }
    if (fetched?.id === sessionId) return fetched.state;
    return { status: "loading" };
  }, [sessionId, fetched]);

  const activePlayer =
    playerSessionId === sessionId &&
    viewState !== "idle" &&
    viewState.status === "ready"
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

        if (res.status === 401) {
          router.push("/login");
          return;
        }
        if (res.status === 404) {
          setFetched({
            id: sessionId,
            state: { status: "error", message: "Session not found." },
          });
          return;
        }
        if (res.status === 400) {
          setFetched({
            id: sessionId,
            state: {
              status: "error",
              message: "Invalid session id (UUID expected).",
            },
          });
          return;
        }
        if (res.status === 502) {
          setFetched({
            id: sessionId,
            state: {
              status: "error",
              message: "Could not reach the API (502). Is it running?",
            },
          });
          return;
        }
        if (!res.ok) {
          setFetched({
            id: sessionId,
            state: {
              status: "error",
              message: `Load failed (HTTP ${res.status}).`,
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
                "Recording cannot be played: need at least 2 events and one full snapshot.",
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
                : "An unexpected error occurred.",
          },
        });
      }
    })();

    return () => ac.abort();
  }, [sessionId, router]);

  const markers = useMemo(
    () =>
      viewState !== "idle" && viewState.status === "ready"
        ? extractMarkers(viewState.events)
        : [],
    [viewState],
  );

  const initialOffsetMs = useMemo(() => {
    if (viewState === "idle" || viewState.status !== "ready") return undefined;
    return parseJumpTarget(tParam, viewState.events, markers);
  }, [viewState, tParam, markers]);

  const onReady = useCallback(
    (handle: ReplayPlayerHandle) => {
      setPlayer(handle);
      setPlayerSessionId(sessionId);
      setCurrentTimeMs(0);
    },
    [sessionId],
  );

  const onTime = useCallback((ms: number) => {
    setCurrentTimeMs(ms);
  }, []);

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
    activePlayer.goto(Math.max(0, offsetMs), true);
  }

  return (
    <div className="mx-auto flex w-full max-w-6xl flex-col gap-6 px-4 py-8">
      <header className="flex flex-col gap-2">
        <h1 className="text-2xl font-semibold tracking-tight">Session replay</h1>
        <p className="text-sm text-[var(--muted)]">
          Open a recording with a session id or the Watch link from an error
          detail. Click a console row to jump.
        </p>
      </header>

      <form onSubmit={submit} className="flex flex-wrap items-end gap-3">
        <label className="flex min-w-[16rem] flex-1 flex-col gap-1 text-sm">
          <span className="font-medium">Session id</span>
          <input
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            placeholder="550e8400-e29b-41d4-a716-446655440000"
            className="rounded border border-[var(--border)] bg-[var(--surface)] px-3 py-2 font-mono text-sm outline-none focus:border-[var(--muted)]"
            spellCheck={false}
            autoComplete="off"
          />
        </label>
        <button
          type="submit"
          className="rounded bg-[var(--accent)] px-4 py-2 text-sm font-medium text-[var(--accent-fg)] hover:opacity-90"
        >
          Load
        </button>
      </form>

      {viewState === "idle" && (
        <p className="text-sm text-[var(--muted)]">
          Enter a session id to get started.
        </p>
      )}
      {viewState !== "idle" && viewState.status === "loading" && (
        <p className="text-sm text-[var(--muted)]">Loading…</p>
      )}
      {viewState !== "idle" && viewState.status === "error" && (
        <p className="rounded border border-[var(--danger-border)] bg-[var(--danger-bg)] px-3 py-2 text-sm text-[var(--danger-fg)]">
          {viewState.message}
        </p>
      )}

      {viewState !== "idle" && viewState.status === "ready" && (
        <div className="flex flex-col gap-4 lg:flex-row">
          <div className="min-w-0 flex-1 overflow-x-auto rounded border border-[var(--border)] bg-[var(--surface)] p-2">
            <ReplayPlayer
              events={viewState.events}
              onReady={onReady}
              onTime={onTime}
              initialOffsetMs={initialOffsetMs}
            />
          </div>
          <ConsolePanel
            markers={markers}
            currentTimeMs={currentTimeMs}
            onJump={jumpTo}
          />
        </div>
      )}
    </div>
  );
}

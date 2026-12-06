"use client";

import { useEffect, useRef } from "react";
import { KindBadge } from "@/components/KindBadge";
import { formatOffset, type ReplayMarker } from "./markers";

type Props = {
  markers: ReplayMarker[];
  currentTimeMs: number;
  onJump: (offsetMs: number) => void;
};

export function ConsolePanel({ markers, currentTimeMs, onJump }: Props) {
  const listRef = useRef<HTMLUListElement>(null);
  const activeKeyRef = useRef<string | null>(null);

  let activeKey: string | null = null;
  for (let i = markers.length - 1; i >= 0; i--) {
    const m = markers[i];
    if (m && m.offsetMs <= currentTimeMs) {
      activeKey = m.key;
      break;
    }
  }

  useEffect(() => {
    if (!activeKey || activeKey === activeKeyRef.current) return;
    activeKeyRef.current = activeKey;
    const el = listRef.current?.querySelector(`[data-key="${activeKey}"]`);
    el?.scrollIntoView({ block: "nearest", behavior: "smooth" });
  }, [activeKey]);

  return (
    <aside className="flex w-full shrink-0 flex-col lg:w-80">
      <h2 className="mb-2 text-sm font-semibold">
        Console ({markers.length})
      </h2>
      {markers.length === 0 ? (
        <p className="text-sm text-[var(--muted)]">
          No er:error / er:console records.
        </p>
      ) : (
        <ul
          ref={listRef}
          className="flex max-h-[28rem] flex-col gap-1.5 overflow-y-auto"
        >
          {markers.map((m) => {
            const isFuture = m.offsetMs > currentTimeMs;
            const isActive = m.key === activeKey;
            return (
              <li key={m.key} data-key={m.key}>
                <button
                  type="button"
                  onClick={() => onJump(m.offsetMs)}
                  className={`w-full rounded border px-2 py-2 text-left text-sm transition-opacity ${
                    isActive
                      ? "border-[var(--border)] bg-[var(--row-active)]"
                      : "border-[var(--border)] bg-[var(--surface)]"
                  }`}
                  style={
                    isFuture
                      ? { opacity: "var(--row-future)" }
                      : undefined
                  }
                >
                  <div className="mb-1 flex items-center justify-between gap-2">
                    <span className="font-mono text-xs text-[var(--muted)]">
                      {formatOffset(m.offsetMs)}
                    </span>
                    <KindBadge kind={m.kind} />
                  </div>
                  <p className="break-words">{m.label}</p>
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </aside>
  );
}

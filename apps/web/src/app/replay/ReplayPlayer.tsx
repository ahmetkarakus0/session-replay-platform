"use client";

import { useEffect, useRef } from "react";
import type { ReplayEvent } from "@/lib/shared";
import type Player from "rrweb-player";
import "rrweb-player/dist/style.css";

export type ReplayPlayerHandle = {
  goto: (timeOffset: number, play?: boolean) => void;
  play: () => void;
};

type Props = {
  events: ReplayEvent[];
  onReady?: (handle: ReplayPlayerHandle) => void;
  onTime?: (ms: number) => void;
  /** Initial seek offset (player timeline ms) applied once on mount. */
  initialOffsetMs?: number;
};

export function ReplayPlayer({
  events,
  onReady,
  onTime,
  initialOffsetMs,
}: Props) {
  const containerRef = useRef<HTMLDivElement>(null);
  const playerRef = useRef<Player | null>(null);
  const onTimeRef = useRef(onTime);

  useEffect(() => {
    onTimeRef.current = onTime;
  }, [onTime]);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    let cancelled = false;
    let player: Player | null = null;

    void (async () => {
      const { default: RrwebPlayer } = await import("rrweb-player");
      if (cancelled || !containerRef.current) return;

      el.replaceChildren();
      player = new RrwebPlayer({
        target: el,
        props: {
          events,
          autoPlay: true,
          showController: true,
          skipInactive: true,
        },
      });
      playerRef.current = player;

      player.addEventListener("ui-update-current-time", (event) => {
        const payload = event as { payload?: number };
        const ms =
          typeof payload.payload === "number"
            ? payload.payload
            : typeof event === "number"
              ? event
              : 0;
        onTimeRef.current?.(ms);
      });

      const handle: ReplayPlayerHandle = {
        goto: (timeOffset, play) => player?.goto(timeOffset, play),
        play: () => player?.play(),
      };

      if (
        typeof initialOffsetMs === "number" &&
        Number.isFinite(initialOffsetMs)
      ) {
        player.goto(Math.max(0, initialOffsetMs), true);
      }

      onReady?.(handle);
    })();

    return () => {
      cancelled = true;
      playerRef.current = null;
      if (player) {
        (player as unknown as { $destroy: () => void }).$destroy();
      }
      el.replaceChildren();
    };
  }, [events, onReady, initialOffsetMs]);

  return <div ref={containerRef} className="rrweb-player-host w-full" />;
}

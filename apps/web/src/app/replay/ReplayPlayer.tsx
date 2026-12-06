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
};

export function ReplayPlayer({ events, onReady }: Props) {
  const containerRef = useRef<HTMLDivElement>(null);
  const playerRef = useRef<Player | null>(null);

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

      onReady?.({
        goto: (timeOffset, play) => player?.goto(timeOffset, play),
        play: () => player?.play(),
      });
    })();

    return () => {
      cancelled = true;
      playerRef.current = null;
      if (player) {
        // rrweb-player is a Svelte component; typings omit $destroy.
        (player as unknown as { $destroy: () => void }).$destroy();
      }
      el.replaceChildren();
    };
  }, [events, onReady]);

  return <div ref={containerRef} className="rrweb-player-host w-full" />;
}

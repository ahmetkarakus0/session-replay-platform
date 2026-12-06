"use client";

import { useEffect, useRef } from "react";
import type { ReplayEvent } from "@/lib/shared";
import type RrwebPlayer from "rrweb-player";
import "rrweb-player/dist/style.css";
import "./replay-player.css";

// rrweb-player's typings extend Svelte's SvelteComponent, but `svelte` is not
// installed, so `$set` is missing from the inferred type (breaks `next build`).
type Player = RrwebPlayer & {
  $set: (props: { width?: number; height?: number }) => void;
};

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

const ASPECT_RATIO = 9 / 16;
const MIN_WIDTH = 280;

function sizeForWidth(containerWidth: number): { width: number; height: number } {
  const width = Math.max(MIN_WIDTH, Math.floor(containerWidth));
  return { width, height: Math.round(width * ASPECT_RATIO) };
}

export function ReplayPlayer({
  events,
  onReady,
  onTime,
  initialOffsetMs,
}: Props) {
  const containerRef = useRef<HTMLDivElement>(null);
  const playerRef = useRef<Player | null>(null);
  const onTimeRef = useRef(onTime);
  const onReadyRef = useRef(onReady);
  const initialOffsetRef = useRef(initialOffsetMs);

  useEffect(() => {
    onTimeRef.current = onTime;
  }, [onTime]);

  useEffect(() => {
    onReadyRef.current = onReady;
  }, [onReady]);

  useEffect(() => {
    initialOffsetRef.current = initialOffsetMs;
  }, [initialOffsetMs]);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    let cancelled = false;
    let player: Player | null = null;
    let creating = false;
    let lastWidth = 0;

    const applySize = (width: number) => {
      if (!player || width <= 0) return;
      if (Math.abs(width - lastWidth) < 1) return;
      lastWidth = width;
      const size = sizeForWidth(width);
      player.$set({ width: size.width, height: size.height });
      player.triggerResize();
    };

    const createPlayer = async (width: number) => {
      if (cancelled || player || creating || width <= 0) return;
      creating = true;
      lastWidth = width;
      const size = sizeForWidth(width);

      try {
        const { default: RrwebPlayer } = await import("rrweb-player");
        if (cancelled || !containerRef.current || player) return;

        el.replaceChildren();
        player = new RrwebPlayer({
          target: el,
          props: {
            events,
            width: size.width,
            height: size.height,
            autoPlay: true,
            showController: true,
            skipInactive: true,
          },
        }) as Player;
        playerRef.current = player;

        // Force dark controller chrome (rrweb's scoped CSS beats plain overrides).
        const controller = el.querySelector<HTMLElement>(".rr-controller");
        if (controller) {
          controller.style.setProperty("background", "#111111", "important");
          controller.style.setProperty("color", "#ffffff", "important");
        }

        // Re-measure after mount — layout may have settled during the import.
        const freshWidth = el.clientWidth;
        if (freshWidth > 0) applySize(freshWidth);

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

        const seek = initialOffsetRef.current;
        if (typeof seek === "number" && Number.isFinite(seek)) {
          player.goto(Math.max(0, seek), true);
        }

        onReadyRef.current?.(handle);
      } finally {
        creating = false;
      }
    };

    const ro = new ResizeObserver((entries) => {
      const width = entries[0]?.contentRect.width ?? el.clientWidth;
      if (width <= 0) return;
      if (!player) {
        void createPlayer(width);
        return;
      }
      applySize(width);
    });
    ro.observe(el);

    if (el.clientWidth > 0) {
      void createPlayer(el.clientWidth);
    }

    return () => {
      cancelled = true;
      ro.disconnect();
      playerRef.current = null;
      if (player) {
        (player as unknown as { $destroy: () => void }).$destroy();
      }
      el.replaceChildren();
    };
  }, [events]);

  return <div ref={containerRef} className="rrweb-player-host w-full" />;
}

import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { ReplayEvent } from "@errorreplay/shared";
import { EventBuffer } from "./buffer.js";
import type { Transport, TransportBatch } from "./transport.js";

function fakeEvent(n: number): ReplayEvent {
  return { type: 3, timestamp: n, data: {} } as ReplayEvent;
}

function mockTransport(): Transport & {
  batches: TransportBatch[];
  flushCalls: number;
} {
  const batches: TransportBatch[] = [];
  let flushCalls = 0;
  return {
    batches,
    get flushCalls() {
      return flushCalls;
    },
    enqueue(batch: TransportBatch) {
      batches.push(batch);
    },
    flush() {
      flushCalls += 1;
    },
  } as unknown as Transport & {
    batches: TransportBatch[];
    flushCalls: number;
  };
}

describe("EventBuffer", () => {
  it("flushes when event threshold is reached", () => {
    const transport = mockTransport();
    const buf = new EventBuffer({
      transport,
      eventThreshold: 3,
      sizeThreshold: 1_000_000,
      intervalMs: 60_000,
      schedule: () => 0 as unknown as ReturnType<typeof setTimeout>,
      clearSchedule: () => {},
    });

    buf.pushEvent(fakeEvent(1));
    buf.pushEvent(fakeEvent(2));
    assert.equal(transport.batches.length, 0);
    buf.pushEvent(fakeEvent(3));
    assert.equal(transport.batches.length, 1);
    assert.equal(transport.batches[0]?.events.length, 3);
    buf.stop();
  });

  it("flushes on interval", () => {
    const transport = mockTransport();
    const ticks: Array<() => void> = [];
    const buf = new EventBuffer({
      transport,
      eventThreshold: 100,
      intervalMs: 5_000,
      schedule: (fn) => {
        ticks.push(fn);
        return 1 as unknown as ReturnType<typeof setTimeout>;
      },
      clearSchedule: () => {},
    });

    buf.pushEvent(fakeEvent(1));
    assert.equal(transport.batches.length, 0);
    const tick = ticks[0];
    assert.ok(tick);
    tick();
    assert.equal(transport.batches.length, 1);
    buf.stop();
  });

  it("manual flush drains events", () => {
    const transport = mockTransport();
    const buf = new EventBuffer({
      transport,
      eventThreshold: 100,
      intervalMs: 60_000,
      schedule: () => 0 as unknown as ReturnType<typeof setTimeout>,
      clearSchedule: () => {},
    });
    buf.pushEvent(fakeEvent(1));
    buf.flush();
    assert.equal(transport.batches.length, 1);
    assert.equal(buf.size, 0);
    buf.stop();
  });
});

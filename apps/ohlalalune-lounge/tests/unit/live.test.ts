import type { StageCue } from "@ohlalalune/contracts";
import { describe, expect, it } from "vitest";

import { waitBefore } from "@/live/backoff";
import { isAtLeastAsNew, segmentAt } from "@/live/cue";
import { SAMPLES_PER_ROUND, ServerClock } from "@/live/serverClock";

const cue = (...order: [number, number, number]): StageCue => ({
  order,
  sceneryKey: "velvet_room",
  current: { segmentId: "one", kind: "waiting", startsAtMilliseconds: 0 },
});

describe("ServerClock", () => {
  it("believes the fastest answer of a round", () => {
    let local = 1_000;
    const clock = new ServerClock(() => local);
    const serverIsAhead = 500_000;
    // Slow answers, delayed in one direction only, are wrong by half the delay.
    for (let sample = 0; sample < SAMPLES_PER_ROUND; sample += 1) {
      const slowness = sample === 3 ? 10 : 400;
      const received = local + slowness + serverIsAhead;
      clock.addSample(local, received, received, local + slowness + 10);
    }
    local = 2_000;
    expect(clock.serverNow()).toBe(2_000 + serverIsAhead);
  });

  it("uses a guess only until it has measured", () => {
    const clock = new ServerClock(() => 0);
    clock.guess(900);
    expect(clock.serverNow()).toBe(900);
    for (let sample = 0; sample < SAMPLES_PER_ROUND; sample += 1) clock.addSample(0, 105, 105, 10);
    clock.guess(5_000);
    expect(clock.serverNow()).toBe(100);
  });
});

describe("cue", () => {
  it("compares revision first, then round, then segment", () => {
    expect(isAtLeastAsNew(cue(1, 0, 0), null)).toBe(true);
    expect(isAtLeastAsNew(cue(2, 0, 0), cue(1, 9, 9))).toBe(true);
    expect(isAtLeastAsNew(cue(1, 9, 9), cue(2, 0, 0))).toBe(false);
    expect(isAtLeastAsNew(cue(2, 1, 0), cue(2, 0, 7))).toBe(true);
    expect(isAtLeastAsNew(cue(2, 1, 3), cue(2, 1, 3))).toBe(true);
    expect(isAtLeastAsNew(cue(2, 1, 2), cue(2, 1, 3))).toBe(false);
  });

  it("moves on to the next segment by itself", () => {
    const held: StageCue = { ...cue(1, 0, 0), next: { segmentId: "two", kind: "blackout", startsAtMilliseconds: 1_000 } };
    expect(segmentAt(held, 999).segmentId).toBe("one");
    expect(segmentAt(held, 1_000).segmentId).toBe("two");
    expect(segmentAt(cue(1, 0, 0), 9_999).segmentId).toBe("one");
  });
});

describe("waitBefore", () => {
  it("doubles, stops growing and never comes back at once", () => {
    const longest = Array.from({ length: 10 }, (_, attempt) => waitBefore(attempt, () => 1));
    expect(longest.slice(0, 4)).toEqual([500, 1_000, 2_000, 4_000]);
    expect(longest.at(-1)).toBe(15_000);
    expect(waitBefore(0, () => 0)).toBe(250);
  });
});

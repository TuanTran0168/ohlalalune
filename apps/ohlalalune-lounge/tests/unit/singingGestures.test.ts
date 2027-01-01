import { describe, expect, it } from "vitest";

import { armBetween, AT_THE_SIDE, BEATS_IN_PHRASE, type FreeArm, gestureAt } from "@/stage/performers/singingGestures";

const apart = (one: FreeArm, other: FreeArm) => Math.hypot(one.hand[0] - other.hand[0], one.hand[1] - other.hand[1]);
/** A hand that stays where it is still drifts a little. */
const ONE_GESTURE = 0.03;

describe("what the free arm does", () => {
  it("starts at the side and keeps one gesture for a whole phrase", () => {
    const first = gestureAt(BEATS_IN_PHRASE, "heartfelt");
    expect(apart(gestureAt(0, "heartfelt"), AT_THE_SIDE)).toBeLessThan(ONE_GESTURE);
    expect(apart(first, gestureAt(BEATS_IN_PHRASE * 2 - 0.01, "heartfelt"))).toBeLessThan(ONE_GESTURE);
    expect(apart(first, AT_THE_SIDE)).toBeGreaterThan(ONE_GESTURE);
  });

  it("is not the same for everybody", () => {
    expect(apart(gestureAt(BEATS_IN_PHRASE, "shy"), gestureAt(BEATS_IN_PHRASE, "grand"))).toBeGreaterThan(ONE_GESTURE);
  });

  it("goes on however long the song is, and waits before it starts", () => {
    for (let beat = 0; beat < 1_000; beat += 7) expect(gestureAt(beat, "playful").hand).toHaveLength(2);
    expect(apart(gestureAt(-4, "heartfelt"), AT_THE_SIDE)).toBeLessThan(ONE_GESTURE);
  });

  it("goes from one place to the other", () => {
    const [from, to] = [AT_THE_SIDE, gestureAt(BEATS_IN_PHRASE * 3, "heartfelt")];
    expect(armBetween(from, to, 0)).toEqual(from);
    expect(armBetween(from, to, 1).hand[1]).toBeCloseTo(to.hand[1]);
    expect(armBetween(from, to, 0.5).hand[0]).toBeCloseTo((from.hand[0] + to.hand[0]) / 2);
  });
});

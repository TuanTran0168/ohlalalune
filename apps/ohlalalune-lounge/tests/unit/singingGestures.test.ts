import { describe, expect, it } from "vitest";

import { armBetween, AT_THE_SIDE, BEATS_IN_PHRASE, gestureAt } from "@/stage/performers/singingGestures";

describe("what the free arm does", () => {
  it("starts at the side and keeps one gesture for a whole phrase", () => {
    expect(gestureAt(0)).toEqual(AT_THE_SIDE);
    expect(gestureAt(BEATS_IN_PHRASE)).toEqual(gestureAt(BEATS_IN_PHRASE * 2 - 0.01));
    expect(gestureAt(BEATS_IN_PHRASE)).not.toEqual(AT_THE_SIDE);
  });

  it("goes on however long the song is, and rests before it starts", () => {
    for (let beat = 0; beat < 1_000; beat += 7) expect(gestureAt(beat).hand).toHaveLength(2);
    expect(gestureAt(-4)).toEqual(AT_THE_SIDE);
  });

  it("goes from one place to the other", () => {
    const [from, to] = [AT_THE_SIDE, gestureAt(BEATS_IN_PHRASE * 3)];
    expect(armBetween(from, to, 0)).toEqual(from);
    expect(armBetween(from, to, 1).hand[1]).toBeCloseTo(to.hand[1]);
    expect(armBetween(from, to, 0.5).hand[0]).toBeCloseTo((from.hand[0] + to.hand[0]) / 2);
  });
});

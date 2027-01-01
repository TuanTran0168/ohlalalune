import { describe, expect, it } from "vitest";

import { liftAt, lookAt, strokeAt } from "@/stage/performers/band/strokes";

const FASTEST_BEATS_PER_MINUTE = 140;
const FRAMES_PER_SECOND = 60;
const BEATS_IN_A_FRAME = FASTEST_BEATS_PER_MINUTE / 60 / FRAMES_PER_SECOND;
const BEATS = 64;

/** The furthest anything goes between two frames, as a share of the whole way. */
function longestStep(movement: (beat: number) => number): number {
  let longest = 0;
  for (let beat = 0; beat < BEATS; beat += BEATS_IN_A_FRAME) {
    longest = Math.max(longest, Math.abs(movement(beat + BEATS_IN_A_FRAME) - movement(beat)));
  }
  return longest;
}

describe("the hands of the band", () => {
  it.each([
    ["a stroke on every beat", (beat: number) => strokeAt(beat, 1), 0.2],
    ["two strokes in a beat", (beat: number) => strokeAt(beat, 0.5), 0.35],
    ["a hand on the keys", (beat: number) => liftAt(beat, 0.5, 0.25), 0.35],
    ["a look at the singer", lookAt, 0.05],
  ])("%s never jumps, even in the fastest song", (_, movement, longest) => {
    expect(longestStep(movement)).toBeLessThan(longest);
  });

  it("strikes and plays exactly on the beat", () => {
    for (const beat of [0, 1, 7, 32]) {
      expect(strokeAt(beat, 1)).toBeCloseTo(1);
      expect(liftAt(beat, 1)).toBeCloseTo(0);
    }
    expect(strokeAt(0.6, 1)).toBeLessThan(0.1);
    expect(liftAt(0.6, 1)).toBeCloseTo(1);
  });

  it("looks at the singer now and then, and back at the instrument", () => {
    expect(lookAt(4)).toBe(0);
    expect(lookAt(13.5)).toBe(1);
    expect(lookAt(16)).toBe(0);
  });
});

import { describe, expect, it } from "vitest";

import { FramePace } from "@/stage/room/framePace";

const SECOND = 1_000;

/** How many frames are drawn on a screen of this speed, in the second that begins at `from`. */
function framesIn(pace: FramePace, hertz: number, from: number, isStarved = false): number {
  let drawn = 0;
  for (let tick = 0; tick < hertz; tick += 1) if (pace.isDue(from + (tick * SECOND) / hertz, isStarved)) drawn += 1;
  return drawn;
}

describe("how often the stage is drawn", () => {
  it.each([60, 75, 90, 120, 144, 165, 240])("on a screen of %i Hz: smooth, and not more than anybody sees", (hertz) => {
    const drawn = framesIn(new FramePace(), hertz, 0);
    expect(drawn).toBeGreaterThanOrEqual(60);
    expect(drawn).toBeLessThanOrEqual(95);
    // Every frame stays as long as the one before: an uneven pace looks worse than a slower one.
    expect(hertz % drawn === 0 || hertz % (drawn - 1) < 2).toBe(true);
  });

  it("does not mind a recording that needs a moment", () => {
    const pace = new FramePace();
    for (let now = 0; now < 400; now += 16) pace.isDue(now, true);
    expect(framesIn(pace, 60, SECOND)).toBe(60);
  });

  it("gives way step by step to a recording that gets no turn, until the song is over", () => {
    const pace = new FramePace();
    framesIn(pace, 60, 0, true);
    expect(framesIn(pace, 60, SECOND, false)).toBeLessThanOrEqual(31);
    // It still stands still, so the stage gives up more.
    for (let second = 2; second < 5; second += 1) framesIn(pace, 60, second * SECOND, true);
    expect(framesIn(pace, 60, 5 * SECOND)).toBeLessThanOrEqual(16);
    expect(framesIn(pace, 60, 6 * SECOND)).toBeGreaterThanOrEqual(14);
    pace.startAgain();
    expect(framesIn(pace, 60, 7 * SECOND)).toBe(60);
  });
});

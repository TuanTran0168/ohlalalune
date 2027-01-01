import { describe, expect, it } from "vitest";

import { isRunningOut, momentOf } from "@/live/setList";

const SONGS = [0, 200, 400, 600].map((startsAtMilliseconds) => ({
  startsAtMilliseconds,
  endsAtMilliseconds: startsAtMilliseconds + 180,
}));

describe("the set list", () => {
  it("tells what was sung from what comes", () => {
    const momentsAt = (segmentStartsAt: number) => SONGS.map((song) => momentOf(song, segmentStartsAt));
    expect(momentsAt(-1_000)).toEqual(["to_come", "to_come", "to_come", "to_come"]);
    expect(momentsAt(200)).toEqual(["sung", "on_stage", "to_come", "to_come"]);
    // The pause after the second song.
    expect(momentsAt(380)).toEqual(["sung", "sung", "to_come", "to_come"]);
    expect(momentsAt(5_000)).toEqual(["sung", "sung", "sung", "sung"]);
  });

  it("asks for more before it ends", () => {
    expect(isRunningOut(SONGS, 200)).toBe(false);
    expect(isRunningOut(SONGS, 400)).toBe(true);
  });
});

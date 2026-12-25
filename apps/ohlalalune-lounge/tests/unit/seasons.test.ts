import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { Season } from "@/api/director";
import { SeasonCalendar } from "@/live/seasonCalendar";

const CHRISTMAS: Season = { seasonKey: "christmas", startsAtMilliseconds: 1_000, endsAtMilliseconds: 2_000 };
const TEN_MINUTES = 600_000;

describe("SeasonCalendar", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it("begins with its first moment and is over at its last", async () => {
    const calendar = new SeasonCalendar(() => Promise.resolve({ serverTimeMilliseconds: 1_500, seasons: [CHRISTMAS] }));
    expect(calendar.keyAt(1_500)).toBeNull();
    const stop = calendar.follow();
    await vi.advanceTimersByTimeAsync(0);
    expect([999, 1_000, 1_999, 2_000].map(calendar.keyAt)).toEqual([null, "christmas", "christmas", null]);
    expect(calendar.keyNow()).toBe("christmas");
    stop();
  });

  it("asks once for everybody, keeps what it knew when nobody answers, and stops with the last", async () => {
    const read = vi.fn(() => Promise.resolve({ serverTimeMilliseconds: 1_500, seasons: [CHRISTMAS] }));
    const calendar = new SeasonCalendar(read);
    const stops = [calendar.follow(), calendar.follow()];
    await vi.advanceTimersByTimeAsync(0);
    expect(read).toHaveBeenCalledTimes(1);
    read.mockRejectedValueOnce(new Error("away"));
    await vi.advanceTimersByTimeAsync(TEN_MINUTES);
    expect(read).toHaveBeenCalledTimes(2);
    expect(calendar.keyAt(1_500)).toBe("christmas");
    stops[0]?.();
    stops[0]?.();
    await vi.advanceTimersByTimeAsync(TEN_MINUTES);
    expect(read).toHaveBeenCalledTimes(3);
    stops[1]?.();
    await vi.advanceTimersByTimeAsync(TEN_MINUTES);
    expect(read).toHaveBeenCalledTimes(3);
  });
});

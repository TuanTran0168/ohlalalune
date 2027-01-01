import { SINGERS } from "@ohlalalune/contracts";
import { describe, expect, it } from "vitest";

import { VOICES } from "@/playback/voices";
import { CAST } from "@/stage/performers/cast";

describe("the cast", () => {
  const keys = SINGERS.map(({ key }) => key);

  it("has a drawing and a voice for everybody who can be chosen", () => {
    expect(Object.keys(CAST)).toEqual(keys);
    expect(Object.keys(VOICES)).toEqual(keys);
  });

  it("has nobody who sounds like somebody else", () => {
    expect(new Set(Object.values(VOICES).map((voice) => JSON.stringify(voice))).size).toBe(keys.length);
  });

  it("fits everybody under the same lamps", () => {
    for (const { breadth, height } of Object.values(CAST)) {
      expect(height).toBeGreaterThan(0.9);
      expect(height).toBeLessThanOrEqual(1.05);
      expect(breadth).toBeLessThanOrEqual(1.15);
    }
  });
});

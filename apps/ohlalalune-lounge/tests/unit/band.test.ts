import { beforeEach, describe, expect, it, vi } from "vitest";

import type { createLayer } from "@/stage/drawing/brush";
import { Band } from "@/stage/performers/band";
import type { LineUpKey } from "@/stage/performers/band/lineUps";
import type { Frame } from "@/stage/room/frame";
import { loungeNight } from "@/stage/themes/loungeNight";

const seen = vi.hoisted(() => ({ people: 0 }));
vi.mock("@/stage/performers/spotlight", () => ({
  Spotlight: class {
    isNew = true;
    light() {
      this.isNew = false;
      seen.people += 1;
    }
  },
}));

const SINGER_SIZE = 300;
const WIDE = 600;
const NARROW = 170;

/** Everything a brush may be asked for, and nothing of it is drawn. */
const paint = new Proxy({} as ReturnType<typeof createLayer>["paint"], { get: () => () => undefined, set: () => true });

const frameOf = (halfStage: number, isStill: boolean) =>
  ({
    brush: { paint },
    layout: { centerX: halfStage, halfStage, stageY: 500, width: halfStage * 2 },
    places: { singer: null },
    theme: loungeNight,
    mood: { beat: 0, groove: 0, band: 1, stage: 1, light: [255, 200, 150] },
    isMotionReduced: false,
    isStill,
  }) as unknown as Frame;

const peopleIn = (lineUp: LineUpKey, halfStage: number, { frames = 1, isStill = false }) => {
  const band = new Band();
  for (let frame = 0; frame < frames; frame += 1) {
    seen.people = 0;
    band.draw(frameOf(halfStage, isStill), SINGER_SIZE, lineUp, 1);
  }
  return seen.people;
};

describe("the house band", () => {
  beforeEach(() => {
    seen.people = 0;
  });

  it("is complete in a picture that no other follows", () => {
    expect(peopleIn("modern", WIDE, { isStill: true })).toBe(5);
  });

  it("comes on one by one while the room moves, so that no picture takes long", () => {
    expect(peopleIn("modern", WIDE, { frames: 1 })).toBe(1);
    expect(peopleIn("modern", WIDE, { frames: 5 })).toBe(5);
  });

  it("leaves people out on a narrow stage, but never everybody", () => {
    for (const lineUp of ["modern", "brass", "full", "strings", "folk", "cafe", "salon"] as const) {
      expect(peopleIn(lineUp, NARROW, { isStill: true }), lineUp).toBe(2);
    }
  });
});

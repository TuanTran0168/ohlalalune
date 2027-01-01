import { describe, expect, it } from "vitest";

import { layOut, type StagePlaces } from "@/stage/room/layout";
import { MovingPlaces } from "@/stage/room/movingPlaces";
import { AT_THE_TABLE, sittingDown, wayOut } from "@/stage/room/walk";

const WIDE = layOut(1440, 900);
const FRAME = 1 / 60;
const MOOD = { singer: 1, band: 1, screen: 1 };
const LARGE = { x: 400, y: 80, width: 800, height: 450 };
const SMALL = { x: 1000, y: 70, width: 356, height: 200 };
const only = (screen: StagePlaces["screen"]): StagePlaces => ({ screen, singer: null, band: null });

describe("the way out", () => {
  it("begins at the table and ends in the dark", () => {
    const start = wayOut(0, WIDE);
    expect(start.room).toEqual(AT_THE_TABLE);
    expect(start.door.x).toBe(WIDE.width);
    expect(start.veil).toBe(0);
    const end = wayOut(1, WIDE);
    expect(end.hasTurned).toBe(true);
    expect(end.veil).toBe(1);
  });

  it("never shows a gap between the room and the wall with the door", () => {
    for (let step = 0; step <= 100; step += 1) {
      const { door, room } = wayOut(step / 100, WIDE);
      expect(room.x + WIDE.width * room.zoom).toBeCloseTo(door.x);
    }
  });

  it("does not jump", () => {
    let before = wayOut(0, WIDE).door.x;
    for (let step = 1; step <= 200; step += 1) {
      const { x } = wayOut(step / 200, WIDE).door;
      expect(Math.abs(x - before)).toBeLessThan(WIDE.width * 0.05);
      before = x;
    }
  });

  it("lets somebody who came in sit down, and then leaves them alone", () => {
    expect(sittingDown(0, WIDE).zoom).toBeGreaterThan(1);
    expect(sittingDown(3, WIDE)).toEqual(AT_THE_TABLE);
  });
});

describe("the screen", () => {
  it("glides to its other place instead of jumping", () => {
    const places = new MovingPlaces();
    places.follow(only(LARGE), MOOD, WIDE, FRAME);
    let width = LARGE.width;
    let frames = 0;
    while (width > SMALL.width && frames < 200) {
      const next = places.follow(only(SMALL), MOOD, WIDE, FRAME).screen?.width ?? 0;
      expect(width - next).toBeLessThan(LARGE.width * 0.03);
      expect(next).toBeLessThanOrEqual(width);
      width = next;
      frames += 1;
    }
    expect(places.follow(only(SMALL), MOOD, WIDE, FRAME).screen).toEqual(SMALL);
    expect(frames * FRAME).toBeLessThan(1.4);
  });

  it("is where it belongs at once after the window changed", () => {
    const places = new MovingPlaces();
    places.follow(only(LARGE), MOOD, WIDE, FRAME);
    expect(places.follow(only(SMALL), MOOD, layOut(800, 900), FRAME).screen).toEqual(SMALL);
  });
});

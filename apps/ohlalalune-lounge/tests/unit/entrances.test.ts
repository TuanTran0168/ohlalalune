import { describe, expect, it } from "vitest";

import { entranceDoor } from "@/stage/room/doorway";
import { layOut } from "@/stage/room/layout";
import { findScenery } from "@/stage/sceneries";
import { SCENERY_KEYS } from "@/stage/sceneries/names";

const WINDOWS = [
  [1440, 900],
  [390, 844],
  [844, 390],
] as const;

describe("the way in of every place", () => {
  it.each(SCENERY_KEYS)("%s fits every window", (key) => {
    for (const [width, height] of WINDOWS) {
      const door = entranceDoor(findScenery(key), layOut(width, height));
      expect(door.x - door.width / 2).toBeGreaterThan(0);
      expect(door.x + door.width / 2).toBeLessThan(width);
      expect(door.top).toBeGreaterThan(height * 0.2);
      expect(door.street).toBeLessThan(height);
    }
  });

  it.each(SCENERY_KEYS)("%s has doors unless one walks through", (key) => {
    const { doorway, paintDoors } = findScenery(key).entrance;
    expect(Boolean(paintDoors)).toBe(doorway.opens !== "open");
  });

  it("is a different one everywhere", () => {
    const gates = SCENERY_KEYS.map((key) => findScenery(key).entrance.paintGate);
    expect(new Set(gates).size).toBe(SCENERY_KEYS.length);
  });
});

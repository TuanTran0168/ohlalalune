import { describe, expect, it } from "vitest";

import { LINE_UPS, type LineUpKey, OCCASIONS } from "@/stage/performers/band/lineUps";
import { dressed } from "@/stage/performers/band/people";

describe("what the band wears", () => {
  it("goes with the evening, and the person stays the same", () => {
    const [evening, street] = [dressed("drummer", "evening"), dressed("drummer", "street")];
    expect(evening.outfit).not.toBe(street.outfit);
    expect(evening.look).toBe(street.look);
  });

  it("is what they always wear where they have nothing for the evening", () => {
    expect(dressed("trumpeter", "heritage")).toEqual(dressed("trumpeter", "house"));
  });

  it("puts everybody who plays the old instruments into an ao dai", () => {
    expect(LINE_UPS.folk.map(({ musician }) => dressed(musician, OCCASIONS.folk).outfit)).toEqual(
      LINE_UPS.folk.map(() => "ao_dai"),
    );
  });

  it.each(Object.keys(LINE_UPS) as LineUpKey[])("%s: nobody looks like somebody else", (lineUp) => {
    const clothes = LINE_UPS[lineUp].map(({ musician }) => {
      const { hair, outfit, skin, top } = dressed(musician, OCCASIONS[lineUp]);
      return JSON.stringify([hair, outfit, skin, top]);
    });
    expect(new Set(clothes).size).toBe(clothes.length);
  });
});

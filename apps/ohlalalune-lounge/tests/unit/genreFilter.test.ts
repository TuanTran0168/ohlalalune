import { describe, expect, it } from "vitest";

import { genresToChoose, plays } from "@/live/genreFilter";

const shows = (...genres: string[][]) => genres.map((genreKeys) => ({ genreKeys }));

describe("the filter by kind of music", () => {
  it("offers what tells the rooms apart, most common first", () => {
    const calendar = shows(["ballad", "jazz"], ["ballad", "folk"], ["ballad", "folk"], ["ballad"]);
    expect(genresToChoose(calendar)).toEqual(["folk", "jazz"]);
  });

  it("offers nothing where there is little to choose", () => {
    expect(genresToChoose(shows(["ballad"], ["jazz"], ["folk"]))).toEqual([]);
    expect(genresToChoose(shows([], [], [], []))).toEqual([]);
  });

  it("lets everything through until something is chosen", () => {
    const [jazz, silent] = [{ genreKeys: ["jazz"] }, { genreKeys: [] }];
    expect([plays(jazz, null), plays(silent, null), plays(jazz, "jazz"), plays(silent, "jazz")]).toEqual([
      true,
      true,
      true,
      false,
    ]);
  });
});

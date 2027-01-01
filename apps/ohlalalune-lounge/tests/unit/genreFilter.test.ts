import { describe, expect, it } from "vitest";

import { genresToChoose, withGenre } from "@/live/genreFilter";

const shows = (...genres: string[][]) => genres.map((genreKeys) => ({ genreKeys }));

describe("the filter by kind of music", () => {
  it("offers every kind, most common first, also the one that everybody plays", () => {
    const calendar = shows(["ballad", "jazz"], ["folk", "ballad"], ["ballad", "folk"], ["ballad"]);
    expect(genresToChoose(calendar)).toEqual(["ballad", "folk", "jazz"]);
  });

  it("offers nothing where there is little to choose", () => {
    expect(genresToChoose(shows(["ballad"], ["jazz"], ["folk"]))).toEqual([]);
    expect(genresToChoose(shows(["ballad"], ["ballad"], ["ballad"], ["ballad"]))).toEqual([]);
    expect(genresToChoose(shows([], [], [], []))).toEqual([]);
  });

  it("lets everything through until something is chosen", () => {
    const calendar = shows(["jazz"], []);
    expect(withGenre(calendar, null)).toEqual(calendar);
    expect(withGenre(calendar, "jazz")).toEqual(shows(["jazz"]));
  });

  it("puts the rooms that play it most in front", () => {
    const calendar = shows(["folk", "jazz", "ballad"], ["ballad"], ["jazz", "ballad"], ["jazz"]);
    expect(withGenre(calendar, "ballad")).toEqual(shows(["ballad"], ["jazz", "ballad"], ["folk", "jazz", "ballad"]));
  });
});

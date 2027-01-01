import { readFileSync } from "node:fs";

import { THEMES } from "@ohlalalune/contracts";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { ThemeChange } from "@/api/director";
import { lamplightOf } from "@/components/room/lamplight";
import { ThemeCalendar } from "@/live/themeCalendar";
import { type Color, contrastOf, parseColor } from "@/stage/drawing/color";
import { isKnownTheme, USUAL_THEME } from "@/stage/themes/names";
import { houseText } from "@/text/house";

const CHANGES: ThemeChange[] = [
  { themeKey: "lacquer", startsAtMilliseconds: 1_000 },
  { showId: "jazz", themeKey: "lounge_night", startsAtMilliseconds: 2_000 },
  { showId: "jazz", startsAtMilliseconds: 3_000 },
  { themeKey: "lounge_night", startsAtMilliseconds: 4_000 },
];

describe("ThemeCalendar", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  const answering = (changes: ThemeChange[], serverTimeMilliseconds = 1_500) =>
    new ThemeCalendar(() => Promise.resolve({ serverTimeMilliseconds, changes }));

  it("gives a room its own theme, or that of the house", async () => {
    const calendar = answering(CHANGES);
    const stop = calendar.follow();
    await vi.advanceTimersByTimeAsync(0);
    const at = [999, 1_000, 2_000, 3_000, 4_000];
    expect(at.map((moment) => calendar.keyAt(null, moment))).toEqual([null, "lacquer", "lacquer", "lacquer", "lounge_night"]);
    expect(at.map((moment) => calendar.keyAt("jazz", moment))).toEqual([
      null,
      "lacquer",
      "lounge_night",
      "lacquer",
      "lounge_night",
    ]);
    stop();
  });

  it("tells whoever looks at the moment a change starts", async () => {
    const calendar = answering(CHANGES);
    const stop = calendar.follow();
    await vi.advanceTimersByTimeAsync(0);
    const worn: (string | null)[] = [calendar.keyNow()];
    calendar.store.subscribe(() => worn.push(calendar.keyNow()));
    await vi.advanceTimersByTimeAsync(2_600);
    expect(worn.at(-1)).toBe("lounge_night");
    stop();
  });

  it("lets nobody wait in the dark when there is no answer", async () => {
    const calendar = new ThemeCalendar(() => new Promise(() => {}));
    const stop = calendar.follow();
    await vi.advanceTimersByTimeAsync(1_000);
    expect(calendar.store.read().isSettled).toBe(false);
    await vi.advanceTimersByTimeAsync(2_000);
    expect(calendar.store.read().isSettled).toBe(true);
    expect(calendar.keyNow()).toBeNull();
    stop();
  });
});

describe("the themes of the contract", () => {
  it.each(THEMES)("$key can be drawn and has the same name for the staff", ({ key, name }) => {
    if (!isKnownTheme(key)) throw new Error(`nobody draws ${key}`);
    expect(houseText.themes.kinds[key].name).toBe(name);
  });
  it("begins with the usual one", () => expect(THEMES[0]?.key).toBe(USUAL_THEME));
});

const EASY_TO_READ = 4.5;
const styles = readFileSync("src/styles/colours.css", "utf8");

/** The colours that a theme gives to the pages, on top of the usual ones. */
function inksOf(themeKey: string): (name: string) => Color[] {
  const blockOf = (selector: string) => {
    const from = styles.indexOf(`${selector} {`);
    return from < 0 ? "" : styles.slice(from, styles.indexOf("\n}", from));
  };
  const blocks = [blockOf(`:root:has([data-theme="${themeKey}"])`), blockOf(":root")];
  return (name) => {
    const line = blocks.map((block) => new RegExp(`--${name}: ([^;]+);`).exec(block)?.[1]).find((found) => found);
    return (line?.match(/#[0-9a-f]{6}/g) ?? []).map((found) => parseColor(found));
  };
}

describe.each(THEMES)("the pages in $key", ({ key }) => {
  const inks = inksOf(key);
  it.each([
    ["cream", "night"],
    ["cream", "panel"],
    ["cream", "raised"],
    ["soft", "night"],
    ["soft", "panel"],
    ["faint", "panel"],
    ["candle", "night"],
    ["candle", "panel"],
    ["print", "paper"],
    ["on-light", "lamplight"],
    ["on-light", "lamplight-touched"],
  ])("%s can be read on %s", (words, ground) => {
    const grounds = inks(ground);
    expect(grounds.length).toBeGreaterThan(0);
    for (const written of inks(words))
      for (const below of grounds) expect(contrastOf(written, below)).toBeGreaterThan(EASY_TO_READ);
  });
});

/** Whatever colour somebody gives to the lamps of a new place. */
const ANY_LAMP = ["00", "40", "80", "c0", "ff"].flatMap((red, _, steps) =>
  steps.flatMap((green) => steps.map((blue) => `#${red}${green}${blue}`)),
);
const CREAM_WORDS = parseColor("#f7e3cf");
const colorsIn = (value = ""): Color[] =>
  [...value.matchAll(/rgba\((\d+),(\d+),(\d+)/g)].map(([, red, green, blue]) => [Number(red), Number(green), Number(blue)]);

it.each(ANY_LAMP)("buttons and panels in the light of %s can be read", (accentColor) => {
  const look = lamplightOf(accentColor);
  const [lamp] = colorsIn(look["--candle"]);
  const [ink] = colorsIn(look["--on-light"]);
  if (!lamp || !ink) throw new Error("a colour is missing");
  for (const name of ["--panel", "--raised", "--glass"] as const)
    for (const below of colorsIn(look[name])) {
      expect(contrastOf(CREAM_WORDS, below)).toBeGreaterThan(EASY_TO_READ);
      expect(contrastOf(lamp, below)).toBeGreaterThan(EASY_TO_READ);
    }
  for (const below of [...colorsIn(look["--lamplight"]), ...colorsIn(look["--lamplight-touched"])])
    expect(contrastOf(ink, below)).toBeGreaterThan(EASY_TO_READ);
});

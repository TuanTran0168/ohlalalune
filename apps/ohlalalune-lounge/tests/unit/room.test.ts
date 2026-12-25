import type { Performance } from "@ohlalalune/contracts";
import { describe, expect, it } from "vitest";

import { createRandom } from "@/drawing/random";
import { arrange, layOut, SMALLEST_SCREEN } from "@/room/layout";
import { advanceMood, createMood, lightingAt, type MoodInput } from "@/room/mood";
import { createOwnTable, sip, SIP_SECONDS } from "@/room/ownTable";

const WINDOWS = [
  [320, 568],
  [360, 640],
  [390, 844],
  [768, 1024],
  [740, 360],
  [568, 320],
  [1024, 768],
  [1280, 720],
  [1920, 1080],
  [2560, 1080],
] as const;

describe("arrange", () => {
  it.each(WINDOWS)("keeps the player whole, large enough and clear of the bars at %i x %i", (width, height) => {
    const layout = layOut(width, height, true);
    for (const arrangement of ["screen_only", "singer_beside_screen"] as const) {
      const { band, screen, singer } = arrange(layout, arrangement);
      if (!screen) throw new Error("no screen");
      expect(screen.width).toBeGreaterThanOrEqual(SMALLEST_SCREEN);
      expect(screen.height).toBeGreaterThanOrEqual(SMALLEST_SCREEN);
      expect(screen.x).toBeGreaterThanOrEqual(0);
      expect(screen.x + screen.width).toBeLessThanOrEqual(width);
      expect(screen.y).toBeGreaterThanOrEqual(layout.headerHeight);
      expect(screen.y + screen.height).toBeLessThanOrEqual(layout.usable);
      const headOf = (size: number) => layout.stageY - size;
      if (band) expect(headOf(band.size)).toBeGreaterThan(screen.y + screen.height);
      if (singer) {
        const isBeside = singer.x - singer.size * 0.2 > screen.x + screen.width;
        const isBelow = headOf(singer.size) > screen.y + screen.height;
        expect(isBeside || isBelow).toBe(true);
        expect(singer.x + singer.size * 0.2).toBeLessThan(width);
      }
    }
  });

  it("needs no screen for a singer alone", () => {
    expect(arrange(layOut(1280, 720), "singer_only").screen).toBeNull();
  });
});

describe("the singer on stage", () => {
  const at = (singerKey: "woman" | "man"): MoodInput => ({
    segment: { segmentId: singerKey, kind: "interlude", startsAtMilliseconds: 0, singerKey },
    performance: null,
    hasSinger: true,
    houseLight: [255, 255, 255],
    accent: [255, 255, 255],
    serverNow: 1_000,
    deltaSeconds: 0.05,
    energy: 0,
    clapping: 0,
    phones: 0,
    swaying: 0,
  });

  it("leaves before the other one comes in", () => {
    const mood = createMood(at("woman"));
    for (let step = 0; step < 100; step += 1) advanceMood(mood, at("woman"));
    let lastSeen = mood.singer;
    expect(lastSeen).toBeGreaterThan(0.9);
    while (mood.singerKey === "woman") {
      lastSeen = mood.singer;
      advanceMood(mood, at("man"));
    }
    expect(lastSeen).toBeLessThan(0.05);
    for (let step = 0; step < 100; step += 1) advanceMood(mood, at("man"));
    expect(mood.singer).toBeGreaterThan(0.9);
  });
});

describe("lightingAt", () => {
  const song = {
    lighting: [
      { atMilliseconds: 0, colors: ["#ff0000", "#000000"], intensity: 0.5, pulseMilliseconds: 1_000 },
      { atMilliseconds: 8_000, colors: ["#0000ff", "#ffffff"], intensity: 1, pulseMilliseconds: 500 },
    ],
  } as unknown as Performance;

  it("follows the score and fades within each beat", () => {
    expect(lightingAt(song, 0)).toEqual({
      colors: [
        [255, 0, 0],
        [0, 0, 0],
      ],
      intensity: 0.5,
    });
    expect(lightingAt(song, 999).intensity).toBeLessThan(0.5);
    expect(lightingAt(song, 8_000).colors[0]).toEqual([0, 0, 255]);
  });
});

describe("own table", () => {
  it("lets one sip end before the next", () => {
    const table = createOwnTable();
    const full = table.drink;
    expect(sip(table, 10)).toBe(true);
    expect(sip(table, 10 + SIP_SECONDS / 2)).toBe(false);
    expect(table.drink).toBeLessThan(full);
    let seconds = 20;
    while (table.drink < full) sip(table, (seconds += SIP_SECONDS));
    expect(table.drink).toBe(full); // somebody filled the glass again
  });
});

describe("createRandom", () => {
  it("gives everybody the same room", () => {
    const [first, second, other] = [createRandom(77), createRandom(77), createRandom(78)].map((random) =>
      Array.from({ length: 50 }, random),
    );
    expect(first).toEqual(second);
    expect(first).not.toEqual(other);
    expect(first?.every((value) => value >= 0 && value < 1)).toBe(true);
  });
});

import type { Performance, TableView } from "@ohlalalune/contracts";
import { describe, expect, it } from "vitest";

import { createRandom } from "@/stage/drawing/random";
import { arrange, hidesFace, layOut, SMALLEST_SCREEN } from "@/stage/room/layout";
import { advanceMood, createMood, lightingAt, type MoodInput } from "@/stage/room/mood";
import { heightAbove, MovingPlaces } from "@/stage/room/movingPlaces";
import { type OwnPart, Pace, withoutOwnPart } from "@/stage/room/otherGuests";
import {
  createOwnTable,
  drinkAt,
  glassAt,
  isEmpty,
  POUR_SECONDS,
  REFILL_AFTER_SECONDS,
  sip,
  SIP_SECONDS,
} from "@/stage/room/ownTable";
import { Tablemates } from "@/stage/room/tablemates";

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
    for (const arrangement of ["screen_only", "singer_beside_screen", "singer_first"] as const) {
      const { band, screen, singer } = arrange(layout, arrangement);
      if (!screen) throw new Error("no screen");
      expect(screen.width).toBeGreaterThanOrEqual(SMALLEST_SCREEN);
      expect(screen.height).toBeGreaterThanOrEqual(SMALLEST_SCREEN);
      expect(screen.x).toBeGreaterThanOrEqual(0);
      expect(screen.x + screen.width).toBeLessThanOrEqual(width);
      expect(screen.y).toBeGreaterThanOrEqual(layout.headerHeight);
      expect(screen.y + screen.height).toBeLessThanOrEqual(layout.usable);
      const headOf = (size: number) => layout.stageY - size;
      // Beside a small player in the corner only seated musicians are below it.
      const tallest = arrangement === "singer_first" ? 0.75 : 1;
      if (band) expect(headOf(band.size * tallest)).toBeGreaterThan(screen.y + screen.height);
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

describe("a face behind the player", () => {
  const screen = { x: 10, y: 40, width: 380, height: 210 };

  it("is found only where the player really hangs in front of it", () => {
    const under = { x: 200, y: 400 };
    expect(hidesFace(screen, under, 240)).toBe(true);
    expect(hidesFace(screen, under, 140)).toBe(false);
    expect(hidesFace(screen, { x: 400, y: 400 }, 240)).toBe(true);
    expect(hidesFace(screen, { x: 420, y: 400 }, 240)).toBe(false);
    expect(hidesFace(null, under, 240)).toBe(false);
  });
});

describe("the singer on stage", () => {
  const at = (singerKey: "woman" | "man"): MoodInput => ({
    segment: { segmentId: singerKey, kind: "interlude", startsAtMilliseconds: 0, singerKey },
    performance: null,
    hasSinger: true,
    hasBand: true,
    hasScreen: false,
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

  it("changes clothes only out of sight, and is back before the next song", () => {
    const wearing = (costumeKey: MoodInput["segment"]["costumeKey"]): MoodInput => {
      const input = at("woman");
      return { ...input, segment: { ...input.segment, costumeKey } };
    };
    const mood = createMood(wearing("ivory_ao_dai"));
    for (let step = 0; step < 100; step += 1) advanceMood(mood, wearing("ivory_ao_dai"));
    let lastSeen = mood.singer;
    while (mood.costumeKey === "ivory_ao_dai") {
      lastSeen = mood.singer;
      advanceMood(mood, wearing("tan_leather"));
    }
    expect(lastSeen).toBeLessThan(0.05);
    const stepsLeft = 70;
    for (let step = 0; step < stepsLeft; step += 1) advanceMood(mood, wearing("tan_leather"));
    expect(mood.walk).toBe(1);
    expect(mood.singer).toBeGreaterThan(0.9);
  });
});

describe("between two songs", () => {
  const song = (segmentId: string, startsAtMilliseconds: number, serverNow: number): MoodInput => ({
    segment: { segmentId, kind: "song", startsAtMilliseconds },
    performance: {
      beatsPerMinute: 96,
      lighting: [{ atMilliseconds: 0, colors: ["#ff0000", "#000000"], intensity: 1, pulseMilliseconds: 1_000 }],
    } as unknown as Performance,
    hasSinger: true,
    hasBand: true,
    hasScreen: false,
    houseLight: [255, 255, 255],
    accent: [255, 255, 255],
    serverNow,
    deltaSeconds: 1 / 60,
    energy: 0,
    clapping: 0,
    phones: 0,
    swaying: 1,
  });
  const lean = (beat: number) => Math.sin((beat * Math.PI) / 2);

  it("nobody snaps to the new beat, and soon everybody keeps it", () => {
    const mood = createMood(song("one", 0, 60_000));
    let now = 60_000;
    let before = lean(mood.beat);
    let furthest = 0;
    for (let frame = 0; frame < 300; frame += 1) {
      now += 1000 / 60;
      const input = frame < 60 ? song("one", 0, now) : song("two", 61_000, now);
      advanceMood(mood, input);
      furthest = Math.max(furthest, Math.abs(lean(mood.beat) - before));
      before = lean(mood.beat);
    }
    expect(furthest).toBeLessThan(0.12);
    const beatOfTheSong = ((now - 61_000) / 60_000) * 96;
    expect(mood.beat).toBeCloseTo(beatOfTheSong, 1);
  });

  it("the singer walks to the new place and the screen comes down", () => {
    const layout = layOut(1280, 720);
    const [alone, beside] = [arrange(layout, "singer_only"), arrange(layout, "singer_beside_screen")];
    const places = new MovingPlaces();
    const mood = { singer: 1, band: 1, screen: 0 };
    const start = places.follow(alone, mood, layout, 1 / 60).singer?.x ?? 0;
    const next = places.follow(beside, mood, layout, 1 / 60).singer?.x ?? 0;
    const end = beside.singer?.x ?? 0;
    expect(next).toBeGreaterThan(start);
    expect(next - start).toBeLessThan((end - start) * 0.1);
    for (let frame = 0; frame < 200; frame += 1) places.follow(beside, mood, layout, 1 / 60);
    expect(places.follow(beside, mood, layout, 1 / 60).singer?.x).toBeCloseTo(end, 0);
    const screen = beside.screen;
    if (!screen) throw new Error("no screen");
    expect(heightAbove(screen, 0)).toBeGreaterThan(screen.y + screen.height);
    expect(heightAbove(screen, 1)).toBe(0);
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
  });

  it("goes down while the guest drinks, and not before", () => {
    const table = createOwnTable();
    const full = table.drink;
    sip(table, 10);
    expect(drinkAt(table, 10)).toBeCloseTo(full);
    const halfway = drinkAt(table, 10 + SIP_SECONDS / 2);
    expect(halfway).toBeLessThan(full);
    expect(halfway).toBeGreaterThan(table.drink);
    expect(drinkAt(table, 10 + SIP_SECONDS)).toBe(table.drink);
  });

  it("is empty in the end, and then somebody pours", () => {
    const table = createOwnTable();
    const full = table.drink;
    let seconds = 10;
    let sips = 0;
    while (!isEmpty(table)) {
      expect(sip(table, seconds)).toBe(true);
      seconds += SIP_SECONDS + 0.1;
      sips += 1;
    }
    expect(sips).toBe(6);
    const emptyAt = table.sipStartedAt + SIP_SECONDS;
    expect(drinkAt(table, emptyAt)).toBe(0);
    expect(sip(table, emptyAt + 1)).toBe(false); // there is nothing to drink
    expect(drinkAt(table, emptyAt + REFILL_AFTER_SECONDS + POUR_SECONDS / 2)).toBeCloseTo(full / 2);
    expect(drinkAt(table, emptyAt + REFILL_AFTER_SECONDS + POUR_SECONDS)).toBeCloseTo(full);
  });
});

describe("the glass", () => {
  const layout = layOut(390, 780, true);
  const mouth = { x: 200, y: 100 };
  const table = createOwnTable();
  sip(table, 10);
  const glassAfter = (part: number) => glassAt(layout, table, mouth, 10 + part * SIP_SECONDS);

  it("does not leave the table before a hand holds it", () => {
    for (let part = 0; part <= 1; part += 0.01) {
      const { held, raised } = glassAfter(part);
      if (raised > 0) expect(held).toBeCloseTo(1);
    }
  });

  it("is at the mouth while the guest drinks, and ends where it stood", () => {
    expect(glassAfter(0.5)).toMatchObject({ ...mouth, raised: 1, held: 1 });
    const { x, y } = glassAfter(0);
    expect(glassAfter(0.999).x).toBeCloseTo(x);
    expect(glassAfter(2)).toEqual({ x, y, raised: 0, held: 0 });
  });
});

describe("what the others do", () => {
  const still: OwnPart = { claps: 0, cheers: 0, isPhoneLit: false, isSwaying: false };

  it("is nothing when the guest is alone, however much they do", () => {
    const pulse = { audienceCount: 1, gestures: { clap: { rate: 1 }, sway: { share: 1 }, phone_light: { share: 1 } } };
    const others = withoutOwnPart(pulse, { claps: 8, cheers: 1, isPhoneLit: true, isSwaying: true });
    expect(others).toEqual({ clapping: 0, cheering: 0, phones: 0, swaying: 0 });
  });

  it("leaves out only the part of this guest", () => {
    const pulse = { audienceCount: 5, gestures: { sway: { share: 0.4 }, clap: { rate: 0.2 } } };
    expect(withoutOwnPart(pulse, { ...still, isSwaying: true }).swaying).toBeCloseTo(1 / 4);
    expect(withoutOwnPart(pulse, still).swaying).toBeCloseTo(2 / 4);
    // Four claps a second are the full pace of one guest out of five.
    expect(withoutOwnPart(pulse, { ...still, claps: 4 }).clapping).toBeCloseTo(0);
  });

  it("is told as it is while nobody knows how many are here", () => {
    expect(withoutOwnPart({ gestures: { sway: { share: 0.4 } } }, { ...still, isSwaying: true }).swaying).toBe(0.4);
  });

  it("counts only the last second", () => {
    const pace = new Pace();
    for (const at of [0, 300, 900]) pace.add(at);
    expect(pace.at(950)).toBe(3);
    expect(pace.at(1_200)).toBe(2);
    expect(pace.at(3_000)).toBe(0);
  });
});

describe("the people at the table", () => {
  const you = { chairNumber: 1, guestId: "you", displayName: "An" };
  const table: TableView = { tableId: "t", tableNumber: 1, position: "middle", seats: [you] };

  it("walks to another part of the room, and does not jump", () => {
    const mates = new Tablemates();
    mates.sit(null, "you", 0);
    const before = mates.rowsAhead;
    mates.sit({ ...table, position: "near_stage" }, "you", 1);
    mates.advance(0.016, false);
    expect(before - mates.rowsAhead).toBeGreaterThan(0);
    expect(before - mates.rowsAhead).toBeLessThan(0.3);
    for (let step = 0; step < 200; step += 1) mates.advance(0.016, false);
    expect(mates.rowsAhead).toBeCloseTo(1);
  });

  it("sees more rows ahead the further back the table is", () => {
    const rowsAt = (position: "near_stage" | "middle" | "bar_counter") => {
      const mates = new Tablemates();
      mates.sit({ ...table, position }, "you", 0);
      return mates.rowsAhead;
    };
    expect(rowsAt("near_stage")).toBeLessThan(rowsAt("middle"));
    expect(rowsAt("middle")).toBeLessThan(rowsAt("bar_counter"));
  });

  it("raises a glass at the edge of the window towards the middle", () => {
    const layout = layOut(360, 720, true);
    for (const chairNumber of [1, 2, 3, 4]) {
      const mates = new Tablemates();
      mates.sit({ ...table, seats: [{ ...you, chairNumber }] }, "you", 0);
      const { x } = mates.ownMouth(layout);
      expect(x).toBeGreaterThan(0);
      expect(x).toBeLessThan(layout.width - 10);
    }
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

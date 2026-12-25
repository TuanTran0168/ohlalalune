import type { Performance, TableView } from "@ohlalalune/contracts";
import { describe, expect, it } from "vitest";

import { createRandom } from "@/drawing/random";
import { arrange, layOut, SMALLEST_SCREEN } from "@/room/layout";
import { advanceMood, createMood, lightingAt, type MoodInput } from "@/room/mood";
import { type OwnPart, Pace, withoutOwnPart } from "@/room/otherGuests";
import { createOwnTable, drinkAt, isEmpty, POUR_SECONDS, REFILL_AFTER_SECONDS, sip, SIP_SECONDS } from "@/room/ownTable";
import { Tablemates } from "@/room/tablemates";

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

  it("shows a move to another part of the room, not to another chair", () => {
    const mates = new Tablemates();
    expect(mates.sit(null, "you", 0)).toBe(false); // they only came in
    expect(mates.sit(table, "you", 1)).toBe(true);
    expect(mates.sit({ ...table, seats: [{ ...you, chairNumber: 4 }] }, "you", 2)).toBe(false);
    expect(mates.sit({ ...table, position: "near_stage" }, "you", 3)).toBe(true);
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

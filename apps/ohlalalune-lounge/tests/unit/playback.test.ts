import { describe, expect, it } from "vitest";

import { ARRANGEMENTS, CHORDS, LONG_SWING_NOTE, readNote, swing } from "@/playback/arrangements";
import { secondsPerRound } from "@/playback/houseBand";
import { isGuestJump } from "@/playback/youtubeSource";
import { readVideoId } from "@/playback/youtubeVideo";
import { volumeBeforeSleep } from "@/playback/sleepTimer";

describe("the sleep timer", () => {
  const NOW = 1_000_000;

  it.each([
    [null, 1],
    [NOW + 60_000, 1],
    [NOW + 15_000, 0.5],
    [NOW, 0],
    [NOW - 3_600_000, 0],
  ])("with sleep at %s leaves %d of the volume", (sleepsAt, left) => {
    expect(volumeBeforeSleep(sleepsAt, NOW)).toBe(left);
  });
});

describe("arrangements", () => {
  it("reads notes", () => {
    expect(readNote("A4:1")).toEqual({ midi: 69, beats: 1 });
    expect(readNote("C5:1.5")).toEqual({ midi: 72, beats: 1.5 });
    expect(readNote("G#4:.5")).toEqual({ midi: 68, beats: 0.5 });
    expect(readNote("-:2")).toEqual({ midi: null, beats: 2 });
    expect(() => readNote("H4:1")).toThrow();
  });

  it.each(Object.entries(ARRANGEMENTS))("%s: the tune is as long as its chords", (_, arrangement) => {
    const beats = arrangement.melody.reduce((sum, note) => sum + note.beats, 0);
    expect(beats).toBe(arrangement.chords.length * arrangement.beatsPerBar);
  });

  it("swings two short notes, and leaves the others alone", () => {
    const beats = swing(["A4:.5", "C5:.5", "E5:1", "D5:1.5", "C5:.5"].map(readNote)).map((note) => note.beats);
    expect(beats).toEqual([LONG_SWING_NOTE, 1 - LONG_SWING_NOTE, 1, 1.5, 1 - LONG_SWING_NOTE]);
  });

  /** A long note that rubs against the bass sounds like a mistake, however nice the tune. */
  it.each(Object.entries(ARRANGEMENTS))("%s: long notes belong to their chord", (_, { beatsPerBar, chords, melody }) => {
    const COLOURS = new Set([2, 5, 7, 9]); // the ninth, the fourth, the fifth of the bass and the sixth
    let beat = 0;
    for (const note of melody) {
      if (note.midi === null) {
        beat += note.beats;
        continue;
      }
      const { midi: sung } = note;
      const [root, ...upper] = CHORDS[chords[Math.floor(beat / beatsPerBar)] ?? "C"];
      const above = (((sung - root) % 12) + 12) % 12;
      const isInChord = [root, ...upper].some((midi) => (sung - midi) % 12 === 0);
      if (note.beats >= 1.5) expect.soft(isInChord || COLOURS.has(above), `beat ${beat}: ${sung}`).toBe(true);
      beat += note.beats;
    }
  });

  it("knows how long one round takes", () => {
    const song = { arrangement: ARRANGEMENTS.moon_bolero, beatsPerMinute: 60, durationMilliseconds: 0, singer: "woman" as const };
    expect(secondsPerRound(song)).toBe((16 + 2) * 4);
  });
});

describe("isGuestJump", () => {
  it("tells a guest's seek from playing, buffering and advertisements", () => {
    expect(isGuestJump(500, 500)).toBe(false);
    expect(isGuestJump(0, 30_000)).toBe(false);
    expect(isGuestJump(20_000, 500)).toBe(true);
    expect(isGuestJump(-20_000, 500)).toBe(true);
  });
});

describe("a link from YouTube", () => {
  const VIDEO = "3mY-cD25lPs";

  it.each([
    VIDEO,
    `https://www.youtube.com/watch?v=${VIDEO}&list=PL1&t=30s`,
    `youtube.com/watch?v=${VIDEO}`,
    `https://youtu.be/${VIDEO}?si=abc`,
    `https://m.youtube.com/shorts/${VIDEO}`,
    `https://music.youtube.com/watch?v=${VIDEO}`,
    ` https://www.youtube.com/embed/${VIDEO} `,
  ])("is read from %s", (link) => expect(readVideoId(link)).toBe(VIDEO));

  it.each([
    "",
    "không phải link",
    `https://example.com/watch?v=${VIDEO}`,
    "https://www.youtube.com/@artist",
    "https://youtu.be/short",
  ])("is not found in %j", (link) => expect(readVideoId(link)).toBeNull());
});

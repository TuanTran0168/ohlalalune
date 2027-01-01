import { describe, expect, it } from "vitest";

import { ARRANGEMENTS, type ArrangementKey } from "@/playback/arrangements";
import { gather } from "@/playback/ensemble";
import type { Studio } from "@/playback/instruments/studio";
import { Round, secondsPerRound } from "@/playback/round";
import { LINE_UPS, type LineUpKey } from "@/stage/performers/band/lineUps";

const START = 100;

/** When everything happens. Nothing is played, so no sound card is needed. */
const timesOf = (tune: ArrangementKey, lineUp: LineUpKey, number: number) => {
  const song = {
    arrangement: ARRANGEMENTS[tune],
    beatsPerMinute: 90,
    durationMilliseconds: 0,
    singer: "woman" as const,
    lineUp,
  };
  const nobody = {} as Studio;
  const { events } = new Round({ song, ensemble: gather(lineUp), studio: nobody, number, start: START, meter: {} as AudioNode });
  return { times: events.map(({ time }) => time), end: START + secondsPerRound(song) };
};

describe("a round", () => {
  it.each(Object.keys(LINE_UPS) as LineUpKey[])("%s: everything is written inside it, and alike for every guest", (lineUp) => {
    for (const tune of Object.keys(ARRANGEMENTS) as ArrangementKey[]) {
      for (const number of [0, 1, 2]) {
        const { end, times } = timesOf(tune, lineUp, number);
        expect(Math.min(...times)).toBe(START);
        expect(Math.max(...times)).toBeLessThan(end);
        expect(timesOf(tune, lineUp, number).times).toEqual(times);
      }
    }
  });
});

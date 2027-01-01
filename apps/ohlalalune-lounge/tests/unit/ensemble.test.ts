import { describe, expect, it } from "vitest";

import { ARRANGEMENTS, readNote } from "@/playback/arrangements";
import { accompanistsOf, gather } from "@/playback/ensemble";
import { CAJON, KIT } from "@/playback/instruments/drums";
import { accordion, lowKeys, piano } from "@/playback/instruments/keys";
import { acousticGuitar, electricBass, electricGuitar, electricLead, zither } from "@/playback/instruments/pluckedStrings";
import { bambooFlute, cello, saxophone, trumpet, violin } from "@/playback/instruments/singingLines";
import { answersTo, handoverOf, hasInterlude, leaderOf, onlyBefore, onlyFrom } from "@/playback/parts";
import { LINE_UPS, type LineUpKey } from "@/stage/performers/band/lineUps";

const TUNES = Object.entries(ARRANGEMENTS);

describe("who plays what", () => {
  it("is heard from the instruments on stage", () => {
    const soloists = (lineUp: LineUpKey) => gather(lineUp).soloists.map(({ play }) => play);
    expect(soloists("brass")).toEqual([saxophone, trumpet]);
    expect(soloists("modern")).toEqual([electricLead, saxophone]);
    expect(soloists("strings")).toEqual([violin]);
    expect(soloists("folk")).toEqual(expect.arrayContaining([zither, bambooFlute]));
    expect(soloists("salon")).toEqual(expect.arrayContaining([cello, violin]));
    expect(accompanistsOf(gather("cafe"), "keys", null)[0]?.play).toBe(accordion);
    expect(soloists("piano_solo")).toEqual([]);
    expect(gather("modern")).toMatchObject({ bass: electricBass, drums: KIT });
    expect(gather("acoustic").drums).toBe(CAJON);
  });

  it("is silent where nobody plays drums, and the pianist finds the bass", () => {
    expect(gather("piano_solo")).toMatchObject({ bass: lowKeys, drums: undefined });
  });

  it.each(Object.keys(LINE_UPS) as LineUpKey[])("%s: somebody always accompanies and somebody plays the bass", (lineUp) => {
    const ensemble = gather(lineUp);
    expect(ensemble.bass).toBeDefined();
    for (const busy of [null, ...ensemble.soloists]) expect(accompanistsOf(ensemble, "guitar", busy)).not.toHaveLength(0);
  });

  it("gives the pattern to whom the style prefers, unless they carry the tune", () => {
    const strings = gather("strings");
    expect(accompanistsOf(strings, "guitar", null).map(({ play }) => play)).toEqual([acousticGuitar, piano]);
    expect(accompanistsOf(strings, "keys", null).map(({ play }) => play)).toEqual([piano, acousticGuitar]);
    const full = gather("full");
    const guitarist = full.soloists.find(({ play }) => play === electricLead) ?? null;
    expect(accompanistsOf(full, "guitar", null)[0]?.play).toBe(electricGuitar);
    expect(accompanistsOf(full, "guitar", guitarist).map(({ play }) => play)).toEqual([piano]);
  });
});

describe("a round of a tune", () => {
  it("gives every soloist an interlude", () => {
    const led = [0, 1, 2, 3, 4, 5, 6, 7].filter(hasInterlude).map((round) => leaderOf(["saxophone", "trumpet"], round));
    expect(led).toEqual(["trumpet", "saxophone", "trumpet", "saxophone"]);
    expect(leaderOf([], 1)).toBeNull();
  });

  it.each(TUNES)("%s: the band and the singer share the tune, and lose no note", (_, arrangement) => {
    const { melody } = arrangement;
    const handover = handoverOf(arrangement);
    const [band, singer] = [onlyBefore(melody, handover), onlyFrom(melody, handover)];
    melody.forEach((note, index) => {
      expect([band[index]?.midi, singer[index]?.midi].filter((midi) => midi !== null)).toEqual(
        note.midi === null ? [] : [note.midi],
      );
    });
    let beat = 0;
    const starts = melody.map(({ beats }) => (beat += beats) - beats);
    expect(starts).toContain(handover);
  });

  it("lets the singer take the short notes that lead into the second half", () => {
    const shared = onlyFrom(ARRANGEMENTS.auld_lang_syne.melody, handoverOf(ARRANGEMENTS.auld_lang_syne));
    expect(shared.find(({ midi }) => midi !== null)).toEqual(readNote("E5:1"));
  });

  it.each(TUNES)("%s: nobody answers while the singer begins a note", (_, arrangement) => {
    let beat = 0;
    const entrances = arrangement.melody.flatMap(({ beats, midi }) => {
      const start = beat;
      beat += beats;
      return midi === null ? [] : [start];
    });
    for (const round of [0, 1]) {
      const answers = answersTo(arrangement, round);
      for (const { bar, beats, from } of answers) {
        expect(entrances.filter((entrance) => entrance > from && entrance < from + beats)).toEqual([]);
        expect(entrances).not.toContain(from);
        // The chord it was written for still sounds.
        expect(from + beats).toBeLessThanOrEqual((bar + 1) * arrangement.beatsPerBar);
      }
    }
    expect([...answersTo(arrangement, 0), ...answersTo(arrangement, 1)].length).toBeGreaterThan(0);
  });
});

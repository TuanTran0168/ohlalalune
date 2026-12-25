import type { Performance } from "@ohlalalune/contracts";

import type { StyleKey } from "./styles";

export type ArrangementKey = Extract<Performance["source"], { kind: "synthesized" }>["arrangementKey"];

export interface Note {
  midi: number;
  beats: number;
}

export interface Arrangement {
  style: StyleKey;
  beatsPerBar: number;
  loudness: number;
  chords: readonly (keyof typeof CHORDS)[];
  melody: readonly Note[];
}

/** The bass note, then three notes above it. */
export const CHORDS = {
  C: [48, 64, 67, 72],
  G: [43, 62, 67, 71],
  D: [50, 62, 66, 69],
  Am: [45, 60, 64, 69],
  Em: [40, 59, 64, 67],
  Dm: [50, 62, 65, 69],
  F: [41, 60, 65, 69],
  E7: [40, 62, 64, 68],
  B7: [47, 63, 66, 69],
  Am7: [45, 60, 64, 67],
  A7: [45, 61, 64, 67],
  Bm7b5: [47, 62, 65, 69],
  Cmaj7: [48, 59, 64, 67],
  D7: [50, 60, 66, 69],
  Dm7: [50, 60, 65, 69],
  Em7: [40, 59, 62, 67],
  Fmaj7: [41, 60, 64, 69],
  G7: [43, 59, 62, 65],
} as const satisfies Record<string, readonly [number, number, number, number]>;

const NOTE_STEPS: Record<string, number> = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
const NOTES_PER_OCTAVE = 12;
/** Close to a triplet, and still exact in binary, so that a round ends on the beat. */
export const LONG_SWING_NOTE = 0.625;

/** Reads "G#4:1.5": the note, its octave and how many beats it lasts. */
export function readNote(token: string): Note {
  const match = /^([A-G])(#?)(\d):([\d.]+)$/.exec(token);
  const step = NOTE_STEPS[match?.[1] ?? ""];
  if (!match || step === undefined) throw new Error(`not a note: ${token}`);
  return { midi: step + (match[2] ? 1 : 0) + (Number(match[3]) + 1) * NOTES_PER_OCTAVE, beats: Number(match[4]) };
}

const readMelody = (text: string) => text.split(" ").map(readNote);
/** Two short notes in a row become a long and a short one: that is what swings. */
export function swing(melody: readonly Note[]): Note[] {
  let beat = 0;
  return melody.map((note) => {
    const isOffBeat = beat % 1 !== 0;
    beat += note.beats;
    return note.beats === 0.5 ? { ...note, beats: isOffBeat ? 1 - LONG_SWING_NOTE : LONG_SWING_NOTE } : note;
  });
}

const readChords = (text: string) => text.split(" ") as (keyof typeof CHORDS)[];

/** Tunes written for this project, so nobody else holds rights to them. */
export const ARRANGEMENTS: Record<ArrangementKey, Arrangement> = {
  moon_bolero: {
    style: "bolero",
    beatsPerBar: 4,
    loudness: 1,
    chords: readChords("Am Dm G C F Dm E7 Am C G F E7 Am Dm E7 Am"),
    melody: readMelody(
      "A4:1 C5:1 B4:.5 A4:.5 E4:1 F4:1.5 G4:.5 A4:2 B4:1 D5:1 C5:.5 B4:.5 G4:1 E4:1 G4:1 C5:2 A4:1 C5:1 D5:.5 C5:.5 A4:1 F4:1 A4:1 D5:1.5 C5:.5 B4:1 G#4:1 E4:1 D5:1 C5:1 B4:1 A4:2 E5:1.5 D5:.5 C5:1 G4:1 D5:1.5 C5:.5 B4:2 C5:1 A4:1 F4:1 A4:1 G#4:2 B4:2 E5:1 D5:.5 C5:.5 B4:1 A4:1 D5:1 C5:.5 A4:.5 F4:2 E4:1 G#4:1 B4:1 D5:1 A4:4",
    ),
  },
  rain_waltz: {
    style: "waltz",
    beatsPerBar: 3,
    loudness: 0.9,
    chords: readChords("Em C G D Am Em B7 B7 Em G C D Am B7 Em Em"),
    melody: readMelody(
      "B4:2 E5:1 D5:1 C5:1 G4:1 B4:2 D5:1 A4:3 C5:2 A4:1 G4:1 B4:1 E4:1 F#4:2 D#4:1 B4:3 E5:2 D5:1 D5:1 B4:1 G4:1 C5:2 E5:1 D5:1.5 C5:.5 A4:1 C5:1 B4:1 A4:1 B4:2 F#4:1 G4:1 F#4:1 E4:1 E4:3",
    ),
  },
  late_ballad: {
    style: "ballad",
    beatsPerBar: 4,
    loudness: 0.72,
    chords: readChords("C G Am Em F C Dm G F G Em Am Dm G C C"),
    melody: readMelody(
      "E4:1 G4:1 C5:1.5 B4:.5 B4:1 A4:.5 G4:.5 D4:2 C5:1 E5:1 D5:1 C5:1 B4:3 G4:1 A4:1.5 C5:.5 F5:1 E5:1 E5:2 C5:1 G4:1 A4:1 D5:1 F5:1 E5:1 D5:4 A4:1 C5:1 F5:1.5 E5:.5 D5:1 B4:1 G4:2 E5:1 D5:.5 B4:.5 G4:2 C5:1 B4:1 A4:2 D5:1.5 E5:.5 F5:1 A4:1 B4:1 D5:1 G5:1 F5:1 E5:3 D5:1 C5:4",
    ),
  },
  pine_slow_rock: {
    style: "slow_rock",
    beatsPerBar: 4,
    loudness: 0.85,
    chords: readChords("Am F G Em Am F Dm E7 C G F Em Dm E7 Am Am"),
    melody: readMelody(
      "E4:1 A4:1 B4:.75 C5:.25 B4:1 A4:2 C5:1 A4:1 B4:1 D5:1 B4:.75 A4:.25 G4:1 E4:3 G4:1 A4:1 C5:1 E5:1.75 D5:.25 C5:2 A4:1 F4:1 D5:1.75 C5:.25 A4:1 F4:1 G#4:2 B4:2 G4:1 C5:1 E5:2 D5:1 B4:1 G4:2 A4:1 C5:1 F5:1.75 E5:.25 B4:2 G4:1 E4:1 F4:1 A4:1 D5:1 C5:1 B4:1 G#4:1 E4:1 D5:1 C5:1.75 B4:.25 A4:2 A4:4",
    ),
  },
  porch_bossa: {
    style: "bossa",
    beatsPerBar: 4,
    loudness: 0.95,
    chords: readChords("Cmaj7 Cmaj7 Dm7 G7 Cmaj7 A7 Dm7 G7 Fmaj7 G7 Em7 Am7 Dm7 G7 Cmaj7 Cmaj7"),
    melody: readMelody(
      "E5:1.5 D5:.5 B4:1 G4:1 A4:.5 B4:1.5 G4:2 F4:1 A4:.5 C5:1.5 A4:1 B4:2.5 D5:.5 F5:1 E5:1.5 C5:.5 G4:2 A4:.5 C#5:.5 E5:1 G5:1.5 E5:.5 F5:1.5 E5:.5 D5:1 A4:1 B4:3 G4:1 A4:1 C5:.5 E5:1.5 C5:1 D5:1.5 B4:.5 G4:1 B4:1 B4:1 D5:.5 G5:1.5 E5:1 C5:2 E4:1 G4:1 A4:.5 F4:.5 A4:1 D5:1 C5:1 B4:1.5 A4:.5 G4:1 F4:1 E4:1 G4:.5 B4:2.5 C5:4",
    ),
  },
  cellar_swing: {
    style: "swing",
    beatsPerBar: 4,
    loudness: 0.95,
    chords: readChords("Am7 D7 Am7 E7 Am7 D7 Bm7b5 E7 Dm7 G7 Cmaj7 Fmaj7 Bm7b5 E7 Am7 Am7"),
    melody: swing(
      readMelody(
        "A4:.5 C5:.5 E5:1 D5:.5 C5:.5 A4:1 F#4:.5 A4:.5 C5:1 A4:2 G4:.5 A4:.5 C5:1 E5:.5 G5:.5 E5:1 D5:1 B4:1 G#4:2 A4:.5 C5:.5 E5:1 A5:.5 G5:.5 E5:1 F#5:1 D5:.5 C5:.5 A4:2 B4:.5 D5:.5 F5:1 D5:.5 B4:.5 A4:1 G#4:1 B4:1 E4:2 F4:.5 A4:.5 D5:1 C5:.5 A4:.5 F4:1 B4:1 D5:.5 F5:.5 D5:2 E5:.5 D5:.5 C5:1 B4:.5 C5:.5 G4:1 A4:1 C5:.5 E5:.5 C5:2 D5:.5 F5:.5 D5:1 B4:.5 A4:.5 F4:1 E4:.5 G#4:.5 B4:1 D5:1 B4:1 C5:.5 B4:.5 A4:1 E4:.5 G4:.5 A4:1 A4:4",
      ),
    ),
  },
};

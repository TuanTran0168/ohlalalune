import type { Performance } from "@ohlalalune/contracts";

export type ArrangementKey = Extract<Performance["source"], { kind: "synthesized" }>["arrangementKey"];

export interface Note {
  midi: number;
  beats: number;
}

export interface Arrangement {
  style: "bolero" | "waltz" | "ballad";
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
} as const satisfies Record<string, readonly [number, number, number, number]>;

const NOTE_STEPS: Record<string, number> = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
const NOTES_PER_OCTAVE = 12;

/** Reads "G#4:1.5": the note, its octave and how many beats it lasts. */
export function readNote(token: string): Note {
  const match = /^([A-G])(#?)(\d):([\d.]+)$/.exec(token);
  const step = NOTE_STEPS[match?.[1] ?? ""];
  if (!match || step === undefined) throw new Error(`not a note: ${token}`);
  return { midi: step + (match[2] ? 1 : 0) + (Number(match[3]) + 1) * NOTES_PER_OCTAVE, beats: Number(match[4]) };
}

const readMelody = (text: string) => text.split(" ").map(readNote);
const readChords = (text: string) => text.split(" ") as (keyof typeof CHORDS)[];

/** Three tunes written for this project, so nobody else holds rights to them. */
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
};

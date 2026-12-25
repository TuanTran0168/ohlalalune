/** What the instruments of the band can be asked for, counted from the start of the bar. */
export interface Bar {
  /** The bass note of the chord, in a comfortable place on the instrument. */
  low: number;
  /** The fifth above the bass note, or below it when that would be too high. */
  fifth: number;
  /** How many notes the chord has above the bass. */
  tones: number;
  /** From the middle of the tune on, the band plays fuller. */
  isSecondHalf: boolean;
  bass(beat: number, midi: number, beats: number): void;
  /** One note of the chord on the piano or the guitar. */
  pluck(beat: number, tone: number, seconds: number, loudness: number, brightness: number): void;
  brush(beat: number, loudness: number, seconds: number): void;
  strings(): void;
  /** A note of the chord, brought down to the bass. */
  lowTone(tone: number): number;
  /** A note of the chord, an octave higher. */
  sparkle(tone: number, seconds: number, loudness: number): void;
}

type Style = (bar: Bar) => void;

const BOLERO_GUITAR = [
  [0, 0],
  [0.5, 1],
  [0.75, 2],
  [1, 1],
  [1.5, 2],
  [2, 0],
  [2.5, 1],
  [3, 2],
  [3.5, 1],
] as const;
const BALLAD_PIANO = [0, 1, 2, 1, 2, 1, 2, 1] as const;
/** Three notes to a beat, up and down the chord. */
const SLOW_ROCK_PIANO = [0, 1, 2, 1, 2, 1, 0, 1, 2, 1, 2, 1] as const;
/** The guitar plays around the beat, and the bass keeps it. */
const BOSSA_GUITAR = [0, 1, 1.5, 2.5, 3.5] as const;
/** The cymbal says "ting, ting-a-ting". */
const SWING_CYMBAL = [0, 1, 1.625, 2, 3, 3.625] as const;
const SWING_PIANO = [0.625, 2.625] as const;

function strum(bar: Bar, beat: number, seconds: number, loudness: number, brightness: number): void {
  for (let tone = 0; tone < bar.tones; tone += 1) bar.pluck(beat + tone * 0.02, tone, seconds, loudness, brightness);
}

/** How the band accompanies one bar. A new style is one entry here. */
export const STYLES = {
  bolero(bar) {
    bar.bass(0, bar.low, 1.6);
    bar.bass(2, bar.fifth, 1.2);
    bar.bass(3, bar.low, 1);
    for (const [beat, tone] of BOLERO_GUITAR) bar.pluck(beat, tone, 1.1, 0.075, 2600);
    for (const beat of [1, 1.5, 3]) bar.brush(beat, beat === 1.5 ? 0.02 : 0.04, 0.13);
    if (bar.isSecondHalf) bar.strings();
  },
  waltz(bar) {
    bar.bass(0, bar.low, 2.2);
    for (const beat of [1, 2]) {
      strum(bar, beat, 1.3, 0.055, 2200);
      bar.brush(beat, 0.028, 0.2);
    }
    bar.sparkle(2, 2, 0.04);
    bar.strings();
  },
  ballad(bar) {
    bar.bass(0, bar.low, 3);
    BALLAD_PIANO.forEach((tone, step) => bar.pluck(step / 2, tone, 1.9, step % 4 ? 0.07 : 0.095, 2900));
    if (!bar.isSecondHalf) return;
    for (const beat of [1, 3]) bar.brush(beat, 0.045, 0.3);
    bar.strings();
  },
  slow_rock(bar) {
    bar.bass(0, bar.low, 1.8);
    bar.bass(2, bar.fifth, 1.2);
    bar.bass(3, bar.low, 1);
    SLOW_ROCK_PIANO.forEach((tone, step) => bar.pluck(step / 3, tone, 1.4, step % 3 ? 0.05 : 0.08, 2700));
    for (const beat of [1, 3]) bar.brush(beat, 0.055, 0.28);
    if (bar.isSecondHalf) bar.strings();
  },
  bossa(bar) {
    bar.bass(0, bar.low, 1.4);
    bar.bass(1.5, bar.fifth, 0.5);
    bar.bass(2, bar.fifth, 1.4);
    bar.bass(3.5, bar.low, 0.5);
    for (const beat of BOSSA_GUITAR) strum(bar, beat, 0.7, 0.05, 2400);
    for (let step = 0; step < 8; step += 1) bar.brush(step / 2, step % 2 ? 0.022 : 0.012, 0.08);
    if (bar.isSecondHalf) bar.strings();
  },
  swing(bar) {
    // The bass walks through the chord, one step on every beat.
    [bar.low, bar.lowTone(1), bar.fifth, bar.lowTone(0)].forEach((midi, beat) => bar.bass(beat, midi, 0.9));
    for (const beat of SWING_CYMBAL) bar.brush(beat, beat % 2 === 1 ? 0.04 : 0.024, 0.11);
    for (const beat of SWING_PIANO) strum(bar, beat, 0.6, 0.05, 2500);
  },
} satisfies Record<string, Style>;

export type StyleKey = keyof typeof STYLES;

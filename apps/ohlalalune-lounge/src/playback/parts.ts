/** Who does what in a round of a tune. Only the number of the round decides, so the whole room hears the same. */
import type { Arrangement, Note } from "./arrangements";

/** A singer who holds a note this long leaves room behind them. */
const LONG_NOTE = 2;

/** The singer has just sung it, so the band takes the first half of every other round. */
export const hasInterlude = (round: number) => round % 2 === 1;

/** Everybody gets their turn, in interludes and in answers. */
export const leaderOf = <Soloist>(soloists: readonly Soloist[], round: number): Soloist | null =>
  soloists[Math.floor((round + 1) / 2) % soloists.length] ?? null;

/** The first bar of the second half, where the band begins to play fuller. */
export const secondHalfOf = ({ chords }: Arrangement) => Math.ceil(chords.length / 2);

/** The beat where the singer takes over, which includes the short notes that lead into the second half. */
export function handoverOf(arrangement: Arrangement): number {
  const { beatsPerBar, melody } = arrangement;
  const barLine = secondHalfOf(arrangement) * beatsPerBar;
  let beat = 0;
  let handover = barLine;
  for (const { beats, midi } of melody) {
    beat += beats;
    if (beat > barLine) break;
    if ((midi === null || beats >= LONG_NOTE) && barLine - beat < beatsPerBar) handover = beat;
  }
  return handover;
}

function only(melody: readonly Note[], isKept: (beat: number) => boolean): Note[] {
  let beat = 0;
  return melody.map((note) => {
    const kept = isKept(beat) ? note : { ...note, midi: null };
    beat += note.beats;
    return kept;
  });
}

export const onlyBefore = (melody: readonly Note[], end: number) => only(melody, (beat) => beat < end);
export const onlyFrom = (melody: readonly Note[], start: number) => only(melody, (beat) => beat >= start);

export interface Answer {
  /** In which bar of the tune, and from which beat of it. */
  bar: number;
  from: number;
  beats: number;
  /** Which note of the chord. */
  tone: number;
}

/** The answer waits until the note has been heard. */
const WAITS = 1;
const SHORT = 0.5;
const FIGURES = [
  [0, 1, 2],
  [2, 1, 0],
  [1, 2, 1],
  [2, 0, 1],
] as const;

/** Three short notes where the singer breathes or holds on, in every other gap. */
export function answersTo({ beatsPerBar, melody }: Arrangement, round: number): Answer[] {
  const answers: Answer[] = [];
  let beat = 0;
  let gap = 0;
  for (const { beats, midi } of melody) {
    const from = beat + (midi === null ? 0 : WAITS);
    beat += beats;
    if (beats < LONG_NOTE) continue;
    gap += 1;
    if (gap % 2 !== round % 2) continue;
    // The harmony may change in the next bar, and the singer comes back then.
    const end = Math.min(beat, (Math.floor(from / beatsPerBar) + 1) * beatsPerBar);
    const room = end - from;
    const figure = FIGURES[(gap + round) % FIGURES.length] ?? FIGURES[0];
    figure.forEach((tone, step) => {
      const start = step * SHORT;
      const isLast = step === figure.length - 1;
      const length = isLast ? room - start : SHORT;
      if (length > 0 && start < room)
        answers.push({ bar: Math.floor(from / beatsPerBar), from: from + start, beats: length, tone });
    });
  }
  return answers;
}

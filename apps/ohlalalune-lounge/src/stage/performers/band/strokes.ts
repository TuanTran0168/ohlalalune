/**
 * How hands follow the beat. Every movement here takes time in both directions:
 * a hand that is somewhere else in the next frame looks like a fault.
 */
import { clamp, smooth } from "@/stage/drawing/numbers";

/** How much of the time between two strokes is the way there. The rest is the way back. */
const SWING = 0.34;
/** The part of the time between two notes in which a hand leaves the keys. */
const LIFTS_AFTER = 0.2;

/** How far it is from the last stroke to the next one, from 0 to 1. */
const phaseOf = (beat: number, everyBeats: number, offset: number): number => ((((beat + offset) / everyBeats) % 1) + 1) % 1;

/** 1 at the moment of a stroke, and 0 in between. For hands that strike, strum or pluck. */
export function strokeAt(beat: number, everyBeats: number, offset = 0): number {
  const phase = phaseOf(beat, everyBeats, offset);
  const back = 1 - SWING;
  return phase < back ? 1 - smooth(phase / back) : smooth((phase - back) / SWING);
}

/** 0 at the moment of a note, and up to 1 before the next one. For hands that fall on keys. */
export function liftAt(beat: number, everyBeats: number, offset = 0): number {
  const raised = clamp((phaseOf(beat, everyBeats, offset) - LIFTS_AFTER) / (1 - LIFTS_AFTER), 0, 1);
  return Math.sin(raised * Math.PI) ** 2;
}

const LOOKS_AT_BEATS = 16;
const LOOKS_UP_AT = 11;
/** Turning the head takes this many beats. */
const TURNING_BEATS = 1.5;

/** From 0, eyes on the instrument, to 1, a look at the singer. */
export function lookAt(beat: number): number {
  const beats = phaseOf(beat, LOOKS_AT_BEATS, 0) * LOOKS_AT_BEATS;
  return smooth((beats - LOOKS_UP_AT) / TURNING_BEATS) * smooth((LOOKS_AT_BEATS - beats) / TURNING_BEATS);
}

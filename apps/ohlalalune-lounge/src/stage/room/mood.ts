import type { CueSegment, Performance } from "@ohlalalune/contracts";

import { type Color, mix, parseColor } from "@/stage/drawing/color";
import { approach, clamp } from "@/stage/drawing/numbers";
import type { SingerKey } from "@/stage/performers/singerKey";
import { singerOf } from "@/stage/performers/singerKey";

/** How the room feels right now. Every value eases towards its target. */
export interface Mood {
  /** Lamps over the tables. */
  house: number;
  /** Lamps over the stage. */
  stage: number;
  spot: number;
  singer: number;
  /** Who that is, and in which clothes. Changes only while nobody can be seen. */
  singerKey: SingerKey;
  /** Missing when the singer wears what belongs to the evening. */
  costumeKey: CueSegment["costumeKey"];
  /** How many of the band have come on, from 0 to 1. */
  band: number;
  /** How far the screen has come down, from 0 to 1. */
  screen: number;
  /** How far the singer has walked in from the wings. */
  walk: number;
  groove: number;
  beat: number;
  /** What is left of the jump from the beat before, in beats. */
  beatBehind: number;
  /** How loudly the singer sings; moves the mouth. */
  energy: number;
  applause: number;
  phones: number;
  sway: number;
  light: Color;
  secondLight: Color;
}

type SegmentKind = CueSegment["kind"];
type Targets = Pick<Mood, "house" | "stage" | "spot" | "singer" | "groove">;

const TARGETS: Record<SegmentKind, Targets> = {
  closed: { house: 0.5, stage: 0.05, spot: 0, singer: 0, groove: 0.1 },
  waiting: { house: 1, stage: 0.2, spot: 0, singer: 0, groove: 0.15 },
  blackout: { house: 0, stage: 0.02, spot: 0, singer: 0, groove: 0.05 },
  walk_on: { house: 0, stage: 0.85, spot: 1, singer: 1, groove: 0.15 },
  song: { house: 0, stage: 1, spot: 1, singer: 1, groove: 1 },
  interlude: { house: 0.22, stage: 0.85, spot: 1, singer: 1, groove: 0.15 },
  finale: { house: 0.4, stage: 0.85, spot: 1, singer: 1, groove: 0.3 },
  finished: { house: 1, stage: 0.35, spot: 0, singer: 0, groove: 0.1 },
  cancelled: { house: 0.8, stage: 0.05, spot: 0, singer: 0, groove: 0.1 },
};

/** Lights go out slower than they come on. */
const BLACKOUT_SPEED = 1.3;
const LIGHT_SPEED = 1.6;
const WALK_STARTS_AFTER = 0.6;
const WALK_SECONDS = 3.6;
/** In the middle of an evening a singer comes on, or leaves, without ceremony. */
const STROLL_SECONDS = 1.7;
/** Nearer to the wings than this the dark hides them. */
const IN_THE_WINGS = 0.1;
/** The musicians come on one after the other. */
const BAND_SECONDS = 1.7;
/** Below this the singer has left, and another one may come in. */
const SINGER_GONE = 0.04;
const REST_BEATS_PER_SECOND = 1.1;
/** Faster than any song: a beat that is further ahead belongs to another one. */
const FASTEST_BEATS_PER_SECOND = 8;
/** One sway from side to side and back takes this many beats, for everybody: a new song may then start counting again. */
export const SWAY_BEATS = 4;
const BEAT_SPEED = 1.8;
/** A mouth follows a voice within two or three frames, on every screen. */
const VOICE_SPEED = 26;
const SCREEN_SECONDS = 0.9;
/** Part of the intensity that follows the beat; the rest is steady. */
const PULSE_DEPTH = 0.16;
/** The silhouettes welcome and thank the singer for a few seconds. */
const POLITE_APPLAUSE = 0.6;
const POLITE_SECONDS = 5;

export interface MoodInput {
  segment: CueSegment;
  performance: Performance | null;
  hasSinger: boolean;
  hasBand: boolean;
  hasScreen: boolean;
  houseLight: Color;
  accent: Color;
  serverNow: number;
  deltaSeconds: number;
  energy: number;
  /** What the guests do, from 0 to 1. */
  clapping: number;
  phones: number;
  swaying: number;
}

export function createMood(input: MoodInput): Mood {
  const mood: Mood = {
    ...TARGETS[input.segment.kind],
    singer: 0,
    singerKey: singerOf(input.segment),
    costumeKey: input.segment.costumeKey,
    band: Number(input.hasBand),
    screen: 0,
    walk: Number(input.hasSinger && TARGETS[input.segment.kind].singer > 0),
    beat: beatOf(input),
    beatBehind: 0,
    energy: 0,
    applause: 0,
    phones: 0,
    sway: 0,
    light: input.houseLight,
    secondLight: input.accent,
  };
  advanceMood(mood, input);
  return mood;
}

export function advanceMood(mood: Mood, input: MoodInput): void {
  const { segment, performance, deltaSeconds, serverNow } = input;
  const position = Math.max(0, serverNow - segment.startsAtMilliseconds);
  const seconds = position / 1000;
  const targets = TARGETS[segment.kind];
  const ease = (value: number, target: number, speed: number) => approach(value, target, speed, deltaSeconds);

  const lightSpeed = segment.kind === "blackout" ? BLACKOUT_SPEED : LIGHT_SPEED;
  const lighting = performance ? lightingAt(performance, position) : null;
  mood.house = ease(mood.house, targets.house, lightSpeed);
  mood.stage = ease(mood.stage, targets.stage * (lighting?.intensity ?? 1), LIGHT_SPEED);
  mood.spot = ease(mood.spot, input.hasSinger ? targets.spot : 0, 2);
  const singerKey = singerOf(segment);
  if (mood.singer < SINGER_GONE) {
    mood.singerKey = singerKey;
    mood.costumeKey = segment.costumeKey;
  }
  // Whoever has to change clothes goes into the wings for it.
  const isOnStage = input.hasSinger && mood.singerKey === singerKey && mood.costumeKey === segment.costumeKey;
  const isWanted = isOnStage && targets.singer > 0;
  if (segment.kind === "walk_on") mood.walk = clamp((seconds - WALK_STARTS_AFTER) / WALK_SECONDS, 0, 1);
  // Nobody is seen to leave in the dark.
  else if (segment.kind !== "blackout") mood.walk = approachEvenly(mood.walk, Number(isWanted), deltaSeconds / STROLL_SECONDS);
  const isInSight = segment.kind === "blackout" ? isWanted : mood.walk > IN_THE_WINGS;
  mood.singer = ease(mood.singer, Number(isInSight), 2.4);
  mood.band = approachEvenly(mood.band, Number(input.hasBand), deltaSeconds / BAND_SECONDS);
  mood.screen = approachEvenly(mood.screen, Number(input.hasScreen), deltaSeconds / SCREEN_SECONDS);
  mood.groove = ease(mood.groove, targets.groove, 1.2);

  const isWelcome =
    (segment.kind === "walk_on" || segment.kind === "interlude" || segment.kind === "finale") && seconds < POLITE_SECONDS;
  mood.applause = ease(mood.applause, Math.max(isWelcome ? POLITE_APPLAUSE : 0, input.clapping), 2.5);
  mood.phones = ease(mood.phones, input.phones, 1.5);
  mood.sway = ease(mood.sway, input.swaying, 1);
  mood.energy = ease(mood.energy, input.energy, VOICE_SPEED);
  followBeat(mood, beatOf(input), deltaSeconds);

  const colorSpeed = 1 - Math.exp(-deltaSeconds * 1.4);
  mood.light = mix(mood.light, lighting?.colors[0] ?? input.houseLight, colorSpeed);
  mood.secondLight = mix(mood.secondLight, lighting?.colors[1] ?? input.accent, colorSpeed);
}

function beatOf({ performance, segment, serverNow }: MoodInput): number {
  if (!performance) return (serverNow / 1000) * REST_BEATS_PER_SECOND;
  return (Math.max(0, serverNow - segment.startsAtMilliseconds) / 60_000) * performance.beatsPerMinute;
}

/**
 * Everybody keeps the same beat, but a new song starts counting again. Whoever is
 * in the middle of a movement finishes it instead of snapping to the new one.
 */
function followBeat(mood: Mood, beat: number, deltaSeconds: number): void {
  const expected = mood.beat - mood.beatBehind + deltaSeconds * FASTEST_BEATS_PER_SECOND;
  const passed = mood.beat - mood.beatBehind;
  if (beat < passed || beat > expected) {
    const apart = mood.beat - beat;
    mood.beatBehind = apart - Math.round(apart / SWAY_BEATS) * SWAY_BEATS;
  }
  mood.beatBehind = approach(mood.beatBehind, 0, BEAT_SPEED, deltaSeconds);
  mood.beat = beat + mood.beatBehind;
}

function approachEvenly(value: number, target: number, step: number): number {
  return value < target ? Math.min(target, value + step) : Math.max(target, value - step);
}

/** The lighting that the Director composed for this moment of the song. */
export function lightingAt(performance: Performance, position: number): { colors: [Color, Color]; intensity: number } {
  const cue = performance.lighting.findLast((candidate) => candidate.atMilliseconds <= position) ?? performance.lighting[0];
  const phase = ((position - cue.atMilliseconds) % cue.pulseMilliseconds) / cue.pulseMilliseconds;
  return {
    colors: [parseColor(cue.colors[0]), parseColor(cue.colors[1])],
    intensity: cue.intensity * (1 - PULSE_DEPTH * phase),
  };
}

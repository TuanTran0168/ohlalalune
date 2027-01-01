/** Instruments with keys. */
import { filter, frequencyOf, oscillate, type Play, struck, type Studio } from "./studio";

const PIANO = [1, 0.46, 0.26, 0.13, 0.08, 0.05, 0.03] as const;
/** Two strings that are not quite alike. */
const UNISON_CENTS = [-4, 4] as const;
const DULLEST = 300;
const DEFAULT_BRIGHTNESS = 2800;

export const piano: Play = (studio, { brightness = DEFAULT_BRIGHTNESS, loudness, midi, seconds, time }) => {
  const tone = filter(studio, "lowpass", brightness);
  tone.frequency.setValueAtTime(brightness, time);
  tone.frequency.exponentialRampToValueAtTime(Math.max(DULLEST, brightness * 0.22), time + seconds);
  for (const cents of UNISON_CENTS) oscillate(studio, { shape: PIANO, midi, cents }, time, seconds).connect(tone);
  tone.connect(struck(studio, time, seconds, loudness)).connect(studio.out);
};

/** A tine that is struck in front of a pickup: one tone bends another, and less so as it fades. */
const TINE_RATIO = 14;
const TINE_SECONDS = 0.35;

export const electricPiano: Play = (studio, { loudness, midi, seconds, time }) => {
  const envelope = struck(studio, time, seconds * 1.15, loudness * 1.05, 0.004);
  const carrier = oscillate(studio, { shape: "sine", midi }, time, seconds * 1.15);
  const bend = (ratio: number, depth: number, length: number) => {
    const modulator = oscillate(studio, { shape: "sine", midi }, time, length);
    modulator.frequency.value = frequencyOf(midi) * ratio;
    modulator.connect(struck(studio, time, length, depth, 0.002)).connect(carrier.frequency);
  };
  bend(1, frequencyOf(midi) * 0.9, seconds);
  bend(TINE_RATIO, frequencyOf(midi) * 0.35, TINE_SECONDS);
  carrier.connect(envelope).connect(studio.out);
};

const PAD_LOUDNESS = 0.022;
const PAD_CENTS = [-7, 6] as const;

/** A whole chord that swells and goes, from a stage keyboard. */
export function pad(studio: Studio, time: number, chord: readonly number[], seconds: number): void {
  const envelope = studio.context.createGain();
  envelope.gain.setValueAtTime(0, time);
  envelope.gain.linearRampToValueAtTime(PAD_LOUDNESS, time + seconds * 0.4);
  envelope.gain.linearRampToValueAtTime(0, time + seconds * 1.15);
  const tone = filter(studio, "lowpass", 1300);
  for (const midi of chord) {
    for (const cents of PAD_CENTS) oscillate(studio, { shape: "sawtooth", midi, cents }, time, seconds * 1.15).connect(tone);
  }
  tone.connect(envelope).connect(studio.out);
}

const LOW_STRING = [1, 0.5, 0.22, 0.12, 0.06] as const;

/** The left hand of a pianist, when nobody has a bass. */
export const lowKeys: Play = (studio, { loudness, midi, seconds, time }) => {
  const tone = filter(studio, "lowpass", Math.max(700, frequencyOf(midi) * 7));
  oscillate(studio, { shape: LOW_STRING, midi }, time, seconds).connect(tone);
  tone.connect(struck(studio, time, seconds * 1.1, loudness * 0.6, 0.008)).connect(studio.out);
};

/** Steel tongues in moving air, which are bright and never quite in tune with each other. */
const REED = [1, 0.7, 0.62, 0.44, 0.36, 0.26, 0.2, 0.14, 0.1, 0.07] as const;
const MUSETTE_CENTS = [-9, 0, 10] as const;
const BELLOWS_RISE_SECONDS = 0.05;
const BELLOWS_RELEASE_SECONDS = 0.06;
/** A tone that is held all along is heard more than one that is struck. */
const HELD_LOUDNESS = 0.3;

export const accordion: Play = (studio, { loudness, midi, seconds, time }) => {
  const length = seconds + BELLOWS_RELEASE_SECONDS * 5;
  const box = filter(studio, "lowpass", 2700, 0.5);
  for (const cents of MUSETTE_CENTS) oscillate(studio, { shape: REED, midi, cents }, time, length).connect(box);
  const bellows = studio.context.createGain();
  bellows.gain.setValueAtTime(0, time);
  bellows.gain.linearRampToValueAtTime(loudness * HELD_LOUDNESS, time + BELLOWS_RISE_SECONDS);
  bellows.gain.setTargetAtTime(0, time + Math.max(BELLOWS_RISE_SECONDS, seconds), BELLOWS_RELEASE_SECONDS);
  box.connect(bellows).connect(studio.out);
};

/** Instruments that hold a tone as a voice does: horns, flutes and bowed strings. */
import { filter, type Harmonics, hiss, oscillate, type Play } from "./studio";

interface Resonance {
  frequency: number;
  sharpness: number;
  decibels: number;
}

/** What makes one of them sound like itself. */
interface Character {
  harmonics: Harmonics;
  /** Where the body of the instrument rings. */
  body: readonly Resonance[];
  /** A horn opens up when it is blown: from dull to bright, in hertz. */
  opening: { from: number; to: number; seconds: number };
  /** How long it takes until the tone stands. */
  rise: number;
  /** From how far below it comes up to its note, in cents. */
  scoop: number;
  vibrato: { perSecond: number; cents: number; after: number };
  /** Air or hair that is heard next to the tone, and around which pitch. */
  breath: { loudness: number; frequency: number };
}

const SAXOPHONE: Character = {
  harmonics: [1, 0.86, 0.72, 0.42, 0.34, 0.22, 0.16, 0.12, 0.08, 0.06, 0.04],
  body: [
    { frequency: 520, sharpness: 1.2, decibels: 5 },
    { frequency: 1350, sharpness: 1.6, decibels: 4 },
  ],
  opening: { from: 700, to: 2300, seconds: 0.09 },
  rise: 0.045,
  scoop: -55,
  vibrato: { perSecond: 4.9, cents: 20, after: 0.28 },
  breath: { loudness: 0.05, frequency: 1900 },
};

const TRUMPET: Character = {
  harmonics: [0.62, 0.9, 1, 0.84, 0.66, 0.5, 0.36, 0.26, 0.18, 0.12, 0.08, 0.05],
  body: [{ frequency: 1250, sharpness: 1.1, decibels: 5 }],
  opening: { from: 600, to: 3100, seconds: 0.07 },
  rise: 0.028,
  scoop: -18,
  vibrato: { perSecond: 5.4, cents: 11, after: 0.4 },
  breath: { loudness: 0.018, frequency: 2600 },
};

const VIOLIN: Character = {
  harmonics: [1, 0.72, 0.6, 0.44, 0.38, 0.24, 0.2, 0.15, 0.12, 0.09, 0.07, 0.05],
  body: [
    { frequency: 290, sharpness: 2, decibels: 3 },
    { frequency: 460, sharpness: 2, decibels: 4 },
    { frequency: 2600, sharpness: 1, decibels: 5 },
  ],
  opening: { from: 2200, to: 3600, seconds: 0.16 },
  rise: 0.085,
  scoop: -12,
  vibrato: { perSecond: 5.9, cents: 22, after: 0.16 },
  breath: { loudness: 0.022, frequency: 3400 },
};

const CELLO: Character = {
  harmonics: [1, 0.84, 0.62, 0.5, 0.34, 0.28, 0.18, 0.14, 0.1, 0.07, 0.05],
  body: [
    { frequency: 190, sharpness: 1.6, decibels: 4 },
    { frequency: 420, sharpness: 1.8, decibels: 3 },
    { frequency: 1500, sharpness: 1, decibels: 3 },
  ],
  opening: { from: 1100, to: 2300, seconds: 0.2 },
  rise: 0.11,
  scoop: -14,
  vibrato: { perSecond: 5.2, cents: 19, after: 0.2 },
  breath: { loudness: 0.02, frequency: 2200 },
};

/** Almost a pure tone, and much air around it. */
const BAMBOO_FLUTE: Character = {
  harmonics: [1, 0.34, 0.16, 0.05, 0.03],
  body: [{ frequency: 1700, sharpness: 0.9, decibels: 3 }],
  opening: { from: 1500, to: 4200, seconds: 0.08 },
  rise: 0.055,
  scoop: -42,
  vibrato: { perSecond: 5.5, cents: 26, after: 0.22 },
  breath: { loudness: 0.11, frequency: 3100 },
};

const RELEASE_SECONDS = 0.05;
/** Until the release is not heard any more. */
const LETTING_GO = RELEASE_SECONDS * 5;
const SCOOP_SECONDS = 0.07;
/** A tone that is held sinks a little below its beginning. */
const HELD_SHARE = 0.82;

const playing =
  ({ body, breath, harmonics, opening, rise, scoop, vibrato }: Character): Play =>
  (studio, { loudness, midi, seconds, time }) => {
    const { context, out } = studio;
    const length = seconds + LETTING_GO;
    const tone = oscillate(studio, { shape: harmonics, midi }, time, length);
    tone.detune.setValueAtTime(scoop, time);
    tone.detune.linearRampToValueAtTime(0, time + SCOOP_SECONDS);
    if (seconds > vibrato.after * 1.6) {
      const depth = context.createGain();
      depth.gain.setValueAtTime(0, time + vibrato.after);
      depth.gain.linearRampToValueAtTime(vibrato.cents, time + vibrato.after + 0.25);
      const swing = oscillate(studio, { shape: "sine", midi }, time, length);
      swing.frequency.value = vibrato.perSecond;
      swing.connect(depth).connect(tone.detune);
    }
    const mouth = filter(studio, "lowpass", opening.from);
    mouth.frequency.setValueAtTime(opening.from, time);
    mouth.frequency.linearRampToValueAtTime(opening.to, time + opening.seconds);
    mouth.frequency.setTargetAtTime(opening.to * HELD_SHARE, time + opening.seconds, 0.4);
    tone.connect(mouth);
    const air = context.createGain();
    air.gain.value = breath.loudness;
    hiss(studio, time, length)
      .connect(filter(studio, "bandpass", breath.frequency, 0.8))
      .connect(air)
      .connect(mouth);
    const rung = body.reduce<AudioNode>(
      (from, { decibels, frequency, sharpness }) => from.connect(filter(studio, "peaking", frequency, sharpness, decibels)),
      mouth,
    );
    const envelope = context.createGain();
    envelope.gain.setValueAtTime(0, time);
    envelope.gain.linearRampToValueAtTime(loudness, time + rise);
    envelope.gain.setTargetAtTime(loudness * HELD_SHARE, time + rise, 0.3);
    envelope.gain.setTargetAtTime(0, time + Math.max(rise, seconds - RELEASE_SECONDS / 2), RELEASE_SECONDS);
    rung.connect(envelope).connect(out);
  };

export const saxophone = playing(SAXOPHONE);
export const trumpet = playing(TRUMPET);
export const violin = playing(VIOLIN);
export const cello = playing(CELLO);
export const bambooFlute = playing(BAMBOO_FLUTE);

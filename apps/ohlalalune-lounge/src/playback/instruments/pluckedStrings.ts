/** Guitars and basses. */
import { filter, oscillate, type Play, struck } from "./studio";

/** A string plucked near its middle has weak even harmonics. */
const NYLON = [1, 0.34, 0.4, 0.1, 0.16, 0.04, 0.06] as const;
const STEEL = [1, 0.62, 0.5, 0.36, 0.22, 0.16, 0.1, 0.07] as const;
const DEFAULT_BRIGHTNESS = 2600;

export const acousticGuitar: Play = (studio, { brightness = DEFAULT_BRIGHTNESS, loudness, midi, seconds, time }) => {
  const tone = filter(studio, "lowpass", brightness);
  tone.frequency.setValueAtTime(brightness * 1.5, time);
  tone.frequency.exponentialRampToValueAtTime(brightness * 0.3, time + seconds * 0.7);
  // The air in the body, which every note of a wooden guitar has.
  const body = filter(studio, "peaking", 210, 1.1, 4);
  oscillate(studio, { shape: NYLON, midi }, time, seconds).connect(tone);
  tone
    .connect(body)
    .connect(struck(studio, time, seconds, loudness * 1.25, 0.004))
    .connect(studio.out);
};

const LOWEST_STRING = 40;
/** A bass part is written loud, for an instrument that is hard to hear. */
const THUMB_SHARE = 0.36;

/** The bass of somebody who has only a guitar. */
export const guitarThumb: Play = (studio, { loudness, midi, seconds, time }) =>
  acousticGuitar(studio, {
    time,
    midi: midi < LOWEST_STRING ? midi + 12 : midi,
    seconds: seconds * 1.2,
    loudness: loudness * THUMB_SHARE,
    brightness: 900,
  });

/** Pushed a little, as a small amplifier does when it is played. */
const DRIVE = 2.2;
const CURVE_POINTS = 257;
const AMPLIFIER_CURVE = Float32Array.from({ length: CURVE_POINTS }, (_, index) => {
  const input = (index / (CURVE_POINTS - 1)) * 2 - 1;
  return Math.tanh(input * DRIVE) / Math.tanh(DRIVE);
});

/** Clean, for chords and for picking. */
export const electricGuitar: Play = (studio, { loudness, midi, seconds, time }) => {
  const cabinet = filter(studio, "lowpass", 2900, 0.6);
  for (const cents of [-5, 5]) oscillate(studio, { shape: STEEL, midi, cents }, time, seconds * 1.2).connect(cabinet);
  cabinet.connect(struck(studio, time, seconds * 1.2, loudness * 1.05, 0.004)).connect(studio.out);
};

const SLIDE_CENTS = -90;
const SINGING_VIBRATO = { perSecond: 5.1, cents: 16, after: 0.3 } as const;

/** The tune on one string: it sings on, slides into its note, and swings at the end. */
export const electricLead: Play = (studio, { loudness, midi, seconds, time }) => {
  const { context, out } = studio;
  const length = seconds + 0.18;
  const string = oscillate(studio, { shape: STEEL, midi }, time, length);
  string.detune.setValueAtTime(SLIDE_CENTS, time);
  string.detune.linearRampToValueAtTime(0, time + 0.055);
  if (seconds > SINGING_VIBRATO.after * 2) {
    const depth = context.createGain();
    depth.gain.setValueAtTime(0, time + SINGING_VIBRATO.after);
    depth.gain.linearRampToValueAtTime(SINGING_VIBRATO.cents, time + SINGING_VIBRATO.after + 0.3);
    const vibrato = oscillate(studio, { shape: "sine", midi }, time, length);
    vibrato.frequency.value = SINGING_VIBRATO.perSecond;
    vibrato.connect(depth).connect(string.detune);
  }
  const pickup = context.createGain();
  pickup.gain.setValueAtTime(0, time);
  pickup.gain.linearRampToValueAtTime(0.8, time + 0.006);
  pickup.gain.setTargetAtTime(0.34, time + 0.006, 0.7);
  const amplifier = context.createWaveShaper();
  amplifier.curve = AMPLIFIER_CURVE;
  const cabinet = filter(studio, "lowpass", 2400, 0.8);
  const level = context.createGain();
  level.gain.setValueAtTime(loudness, time);
  level.gain.setTargetAtTime(0, time + seconds, 0.045);
  string
    .connect(pickup)
    .connect(amplifier)
    .connect(filter(studio, "highpass", 140))
    .connect(cabinet)
    .connect(level)
    .connect(out);
};

/** Wood and gut. */
export const doubleBass: Play = (studio, { loudness, midi, seconds, time }) => {
  const tone = filter(studio, "lowpass", 520);
  oscillate(studio, { shape: "triangle", midi }, time, seconds).connect(tone);
  tone.connect(struck(studio, time, seconds, loudness, 0.015)).connect(studio.out);
};

const ROUND_WOUND = [1, 0.5, 0.22, 0.12, 0.06] as const;

/** Rounder, and it holds its note. */
export const electricBass: Play = (studio, { loudness, midi, seconds, time }) => {
  const { context, out } = studio;
  const tone = filter(studio, "lowpass", 620);
  tone.frequency.setValueAtTime(1100, time);
  tone.frequency.setTargetAtTime(520, time, 0.12);
  const envelope = context.createGain();
  envelope.gain.setValueAtTime(0, time);
  envelope.gain.linearRampToValueAtTime(loudness * 0.52, time + 0.01);
  envelope.gain.setTargetAtTime(loudness * 0.28, time + 0.02, 0.25);
  envelope.gain.setTargetAtTime(0, time + seconds * 0.88, 0.05);
  oscillate(studio, { shape: ROUND_WOUND, midi }, time, seconds + 0.15).connect(tone);
  tone.connect(envelope).connect(out);
};

/** Thin steel over a hollow board. The left hand presses the string behind its bridge, which makes the note swing. */
const THIN_STEEL = [1, 0.7, 0.42, 0.4, 0.2, 0.2, 0.1, 0.08, 0.05] as const;
const PRESSED = { perSecond: 5.8, cents: 34, after: 0.12, fades: 0.7 } as const;
/** Thin strings ring on after the finger has left. */
const RINGS_ON = 1.6;

export const zither: Play = (studio, { loudness, midi, seconds, time }) => {
  const length = seconds * RINGS_ON;
  const string = oscillate(studio, { shape: THIN_STEEL, midi }, time, length);
  const press = studio.context.createGain();
  press.gain.setValueAtTime(0, time + PRESSED.after);
  press.gain.linearRampToValueAtTime(PRESSED.cents, time + PRESSED.after * 2);
  press.gain.setTargetAtTime(0, time + PRESSED.after * 2, PRESSED.fades);
  const swing = oscillate(studio, { shape: "sine", midi }, time, length);
  swing.frequency.value = PRESSED.perSecond;
  swing.connect(press).connect(string.detune);
  const board = filter(studio, "peaking", 620, 1.2, 4);
  string
    .connect(filter(studio, "lowpass", 4200))
    .connect(board)
    .connect(struck(studio, time, length, loudness * 1.6, 0.002))
    .connect(studio.out);
};

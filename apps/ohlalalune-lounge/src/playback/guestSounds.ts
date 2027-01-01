import { FULL_TURN } from "@/stage/drawing/numbers";
import type { Random } from "@/stage/drawing/random";

/** What a sound of one guest is made with. `out` goes to the room, `echo` to its walls. */
export interface Booth {
  context: AudioContext;
  noise: AudioBuffer;
  random: Random;
  out: AudioNode;
  echo: AudioNode;
}

type Sound = (booth: Booth, startsAt: number) => void;

const CLAP = { tone: 1_350, seconds: 0.022, loudness: 0.55 };
const CLAPS_IN_CHEER = 6;
const BETWEEN_CLAPS = 0.16;
/** Swallowing: a low note that jumps up, once for each gulp. */
const GULPS = [0.28, 0.62, 0.94] as const;
const GULP = { from: 190, to: 520, seconds: 0.11, loudness: 0.3 };
const SLURP = { from: 2_600, to: 3_400, seconds: 0.4, loudness: 0.07 };
const GLASS_IS_SET_DOWN_AFTER = 1.45;
/** A glass that fills up sounds higher and higher, for as long as it is seen to fill. */
const POUR = { from: 420, to: 1_500, seconds: 2, loudness: 0.12 };
/** Shoes on a wooden floor, as the one who wears them hears it. */
const STEPS = { count: 3, every: 0.36, loudness: 0.5, pitch: 88, seconds: 0.11 };
const GLASS_PARTIALS = [
  [2350, 0.05],
  [4180, 0.035],
  [6900, 0.02],
] as const;

/** Two hands: a short noise that rings at one pitch. */
export function writeClap(
  sampleRate: number,
  tone: number,
  random: Random,
  write: (index: number, output: number) => void,
): void {
  const turn = (tone / sampleRate) * FULL_TURN;
  const damping = 0.965;
  let first = 0;
  let second = 0;
  for (let index = 0; index < sampleRate * CLAP.seconds; index += 1) {
    const input = (random() * 2 - 1) * Math.exp(-index / (sampleRate * 0.0035));
    const output = input + 2 * damping * Math.cos(turn) * first - damping * damping * second;
    second = first;
    first = output;
    write(index, output);
  }
}

const clapBuffers = new WeakMap<BaseAudioContext, AudioBuffer>();

function clapBuffer({ context, random }: Booth): AudioBuffer {
  const known = clapBuffers.get(context);
  if (known) return known;
  const buffer = context.createBuffer(1, Math.ceil(context.sampleRate * CLAP.seconds), context.sampleRate);
  const samples = buffer.getChannelData(0);
  let loudest = 0;
  writeClap(context.sampleRate, CLAP.tone, random, (index, output) => {
    samples[index] = output;
    loudest = Math.max(loudest, Math.abs(output));
  });
  for (let index = 0; index < samples.length; index += 1) samples[index] = (samples[index] ?? 0) / loudest;
  clapBuffers.set(context, buffer);
  return buffer;
}

/** Air or water that rushes past, from one pitch to another. */
function rush({ context, noise, out }: Booth, startsAt: number, { from, loudness, seconds, to }: typeof POUR): void {
  const source = context.createBufferSource();
  const tone = context.createBiquadFilter();
  const envelope = context.createGain();
  source.buffer = noise;
  source.loop = true;
  tone.type = "bandpass";
  tone.Q.value = 2.4;
  tone.frequency.setValueAtTime(from, startsAt);
  tone.frequency.exponentialRampToValueAtTime(to, startsAt + seconds);
  envelope.gain.setValueAtTime(0, startsAt);
  envelope.gain.linearRampToValueAtTime(loudness, startsAt + seconds * 0.2);
  envelope.gain.setValueAtTime(loudness, startsAt + seconds * 0.8);
  envelope.gain.linearRampToValueAtTime(0, startsAt + seconds);
  source.connect(tone).connect(envelope).connect(out);
  source.start(startsAt);
  source.stop(startsAt + seconds + 0.05);
}

const clap: Sound = (booth, startsAt) => {
  const { context, echo, out, random } = booth;
  const source = context.createBufferSource();
  source.buffer = clapBuffer(booth);
  source.playbackRate.value = 0.92 + random() * 0.16;
  const level = context.createGain();
  level.gain.value = CLAP.loudness * (0.8 + random() * 0.2);
  source.connect(level).connect(out);
  level.connect(echo);
  source.start(startsAt);
};

const clink: Sound = ({ context, echo, out, random }, startsAt) => {
  for (const [partial, loudness] of GLASS_PARTIALS) {
    const tone = context.createOscillator();
    const envelope = context.createGain();
    tone.frequency.value = partial * (0.95 + random() * 0.1);
    envelope.gain.setValueAtTime(loudness, startsAt);
    envelope.gain.exponentialRampToValueAtTime(0.0002, startsAt + 0.7);
    tone.connect(envelope);
    envelope.connect(out);
    envelope.connect(echo);
    tone.start(startsAt);
    tone.stop(startsAt + 0.75);
  }
};

function gulp({ context, out, random }: Booth, startsAt: number): void {
  const throat = context.createOscillator();
  const envelope = context.createGain();
  throat.frequency.setValueAtTime(GULP.from * (0.94 + random() * 0.12), startsAt);
  throat.frequency.exponentialRampToValueAtTime(GULP.to, startsAt + GULP.seconds);
  envelope.gain.setValueAtTime(0, startsAt);
  envelope.gain.linearRampToValueAtTime(GULP.loudness, startsAt + GULP.seconds * 0.35);
  envelope.gain.exponentialRampToValueAtTime(0.0005, startsAt + GULP.seconds * 1.6);
  throat.connect(envelope).connect(out);
  throat.start(startsAt);
  throat.stop(startsAt + GULP.seconds * 2);
}

function step({ context, out, random }: Booth, startsAt: number): void {
  const heel = context.createOscillator();
  const envelope = context.createGain();
  heel.type = "triangle";
  heel.frequency.setValueAtTime(STEPS.pitch * (1.6 + random() * 0.3), startsAt);
  heel.frequency.exponentialRampToValueAtTime(STEPS.pitch, startsAt + STEPS.seconds * 0.5);
  envelope.gain.setValueAtTime(0, startsAt);
  envelope.gain.linearRampToValueAtTime(STEPS.loudness * (0.8 + random() * 0.2), startsAt + 0.006);
  envelope.gain.exponentialRampToValueAtTime(0.0005, startsAt + STEPS.seconds);
  heel.connect(envelope).connect(out);
  heel.start(startsAt);
  heel.stop(startsAt + STEPS.seconds + 0.02);
}

/**
 * What one guest does sounds like one guest, not like the whole room. Another
 * sound, or a recording in place of one of these, is one entry here.
 */
export const GUEST_SOUNDS = {
  clap,
  clink,
  cheer(booth, startsAt) {
    for (let index = 0; index < CLAPS_IN_CHEER; index += 1) clap(booth, startsAt + index * BETWEEN_CLAPS);
  },
  drink(booth, startsAt) {
    rush(booth, startsAt, SLURP);
    for (const after of GULPS) gulp(booth, startsAt + after);
    clink(booth, startsAt + GLASS_IS_SET_DOWN_AFTER);
  },
  steps(booth, startsAt) {
    for (let index = 0; index < STEPS.count; index += 1) step(booth, startsAt + index * STEPS.every);
  },
  pour: (booth, startsAt) => rush(booth, startsAt, POUR),
} satisfies Record<string, Sound>;

export type GuestSound = keyof typeof GUEST_SOUNDS;

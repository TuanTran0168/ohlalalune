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
interface Struck {
  partials: readonly number[];
  loudness: number;
  seconds: number;
}
const BRASS_RING: Struck = { partials: [3_100, 5_240], loudness: 0.03, seconds: 0.16 };
const LATCH: Struck = { partials: [420, 980, 1_730], loudness: 0.14, seconds: 0.07 };
const THUD: Struck = { partials: [74, 118], loudness: 0.4, seconds: 0.24 };
const WOOD_KNOCK: Struck = { partials: [310, 640], loudness: 0.16, seconds: 0.09 };
/** Two notes, as in every lift that has reached its floor. */
const LIFT_BELL = [1_319, 1_047] as const;
/** Five tubes that the wind moves. They fit every key of the house band. */
const CHIMES = [1_568, 1_760, 2_093, 2_349, 2_637] as const;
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

/** One thing of metal, glass or wood that is struck once. */
function strike({ context, echo, out }: Booth, startsAt: number, { loudness, partials, seconds }: Struck): void {
  partials.forEach((pitch, index) => {
    const tone = context.createOscillator();
    const envelope = context.createGain();
    tone.frequency.value = pitch;
    envelope.gain.setValueAtTime(0, startsAt);
    envelope.gain.linearRampToValueAtTime(loudness / (index + 1), startsAt + 0.004);
    envelope.gain.exponentialRampToValueAtTime(0.0002, startsAt + seconds / (1 + index * 0.5));
    tone.connect(envelope).connect(out);
    envelope.connect(echo);
    tone.start(startsAt);
    tone.stop(startsAt + seconds + 0.05);
  });
}

/** Old hinges: a thin tone that slides up and trembles. */
function creak({ context, out }: Booth, startsAt: number, { from, loudness, seconds, to }: typeof POUR): void {
  const hinge = context.createOscillator();
  const tremble = context.createOscillator();
  const depth = context.createGain();
  const tone = context.createBiquadFilter();
  const envelope = context.createGain();
  hinge.type = "sawtooth";
  hinge.frequency.setValueAtTime(from, startsAt);
  hinge.frequency.linearRampToValueAtTime(to, startsAt + seconds);
  tremble.frequency.value = 23;
  depth.gain.value = from * 0.14;
  tone.type = "bandpass";
  tone.frequency.value = 1_300;
  tone.Q.value = 5;
  envelope.gain.setValueAtTime(0, startsAt);
  envelope.gain.linearRampToValueAtTime(loudness, startsAt + seconds * 0.3);
  envelope.gain.linearRampToValueAtTime(0, startsAt + seconds);
  tremble.connect(depth).connect(hinge.frequency);
  hinge.connect(tone).connect(envelope).connect(out);
  for (const source of [hinge, tremble]) {
    source.start(startsAt);
    source.stop(startsAt + seconds + 0.05);
  }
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
  // Every place opens with a sound of its own.
  curtain_rings(booth, startsAt) {
    rush(booth, startsAt, { from: 900, to: 2_200, seconds: 0.9, loudness: 0.1 });
    for (let ring = 0; ring < 9; ring += 1) strike(booth, startsAt + ring * 0.085 + booth.random() * 0.02, BRASS_RING);
  },
  heavy_door(booth, startsAt) {
    strike(booth, startsAt, LATCH);
    creak(booth, startsAt + 0.12, { from: 84, to: 128, seconds: 0.8, loudness: 0.13 });
    strike(booth, startsAt + 0.95, THUD);
  },
  sliding_door: (booth, startsAt) => rush(booth, startsAt, { from: 340, to: 900, seconds: 0.8, loudness: 0.16 }),
  garden_gate(booth, startsAt) {
    strike(booth, startsAt, LATCH);
    creak(booth, startsAt + 0.08, { from: 210, to: 330, seconds: 0.55, loudness: 0.09 });
  },
  wind_chime(booth, startsAt) {
    CHIMES.forEach((_, index) => {
      const pitch = CHIMES[(index * 3) % CHIMES.length] ?? CHIMES[0];
      strike(booth, startsAt + index * 0.17 + booth.random() * 0.06, {
        partials: [pitch, pitch * 2.76],
        loudness: 0.045,
        seconds: 1.5,
      });
    });
  },
  lift_bell(booth, startsAt) {
    LIFT_BELL.forEach((pitch, index) =>
      strike(booth, startsAt + index * 0.24, { partials: [pitch, pitch * 2], loudness: 0.1, seconds: 0.9 }),
    );
    rush(booth, startsAt + 0.45, { from: 300, to: 760, seconds: 0.8, loudness: 0.14 });
  },
  wooden_boards(booth, startsAt) {
    for (const after of [0, 0.16, 0.34, 0.5]) strike(booth, startsAt + after, WOOD_KNOCK);
    creak(booth, startsAt + 0.2, { from: 120, to: 170, seconds: 0.6, loudness: 0.1 });
  },
  sea_wave(booth, startsAt) {
    rush(booth, startsAt, { from: 260, to: 980, seconds: 1.1, loudness: 0.16 });
    rush(booth, startsAt + 0.9, { from: 980, to: 420, seconds: 1.5, loudness: 0.12 });
  },
  water_steps(booth, startsAt) {
    for (const after of [0, 0.5, 1.05]) rush(booth, startsAt + after, { from: 520, to: 260, seconds: 0.55, loudness: 0.08 });
    strike(booth, startsAt + 0.3, WOOD_KNOCK);
  },
} satisfies Record<string, Sound>;

export type GuestSound = keyof typeof GUEST_SOUNDS;

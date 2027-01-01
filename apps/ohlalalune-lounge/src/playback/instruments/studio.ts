/** What every instrument of the house band is played with. */

/** Where instruments play, and the noise that breath, bows and brushes are cut from. */
export interface Studio {
  context: BaseAudioContext;
  noise: AudioBuffer;
  out: AudioNode;
}

export interface PlayedNote {
  time: number;
  midi: number;
  seconds: number;
  loudness: number;
  /** In hertz: what is above it is dull. Only strings that are struck or plucked listen to it. */
  brightness?: number;
}

export type Play = (studio: Studio, note: PlayedNote) => void;

/** Something exponential never reaches zero. */
export const SILENCE = 0.0004;
/** An instrument rings a little longer than its envelope, so that nothing clicks. */
const TAIL_SECONDS = 0.05;

export const frequencyOf = (midi: number) => 440 * 2 ** ((midi - 69) / 12);

/** The loudness of each harmonic, from the lowest one. */
export type Harmonics = readonly number[];

const waves = new WeakMap<BaseAudioContext, Map<Harmonics, PeriodicWave>>();

/** Each wave is made once for a context, because a song asks for it with every note. */
function waveOf(context: BaseAudioContext, harmonics: Harmonics): PeriodicWave {
  const known = waves.get(context) ?? new Map<Harmonics, PeriodicWave>();
  waves.set(context, known);
  let wave = known.get(harmonics);
  if (!wave) {
    wave = context.createPeriodicWave(new Float32Array(harmonics.length + 1), new Float32Array([0, ...harmonics]));
    known.set(harmonics, wave);
  }
  return wave;
}

export interface Tone {
  /** A plain shape, or the harmonics of a richer one. */
  shape: OscillatorType | Harmonics;
  midi: number;
  cents?: number;
}

export function oscillate({ context }: Studio, { cents = 0, midi, shape }: Tone, time: number, seconds: number): OscillatorNode {
  const tone = context.createOscillator();
  if (typeof shape === "string") tone.type = shape;
  else tone.setPeriodicWave(waveOf(context, shape));
  tone.frequency.value = frequencyOf(midi);
  tone.detune.value = cents;
  tone.start(time);
  tone.stop(time + seconds + TAIL_SECONDS);
  return tone;
}

export function filter(
  { context }: Studio,
  type: BiquadFilterType,
  frequency: number,
  sharpness = 0.7,
  gain = 0,
): BiquadFilterNode {
  const shaped = context.createBiquadFilter();
  shaped.type = type;
  shaped.frequency.value = frequency;
  shaped.Q.value = sharpness;
  shaped.gain.value = gain;
  return shaped;
}

/** Rises at once, and dies away by itself: everything that is struck or plucked. */
export function struck({ context }: Studio, time: number, seconds: number, loudness: number, rise = 0.006): GainNode {
  const envelope = context.createGain();
  envelope.gain.setValueAtTime(0, time);
  envelope.gain.linearRampToValueAtTime(loudness, time + rise);
  envelope.gain.exponentialRampToValueAtTime(SILENCE, time + seconds);
  return envelope;
}

export function hiss({ context, noise }: Studio, time: number, seconds: number): AudioBufferSourceNode {
  const source = context.createBufferSource();
  source.buffer = noise;
  source.loop = true;
  // Starts somewhere else every time, or the same grain is heard with every beat.
  source.start(time, time % 1);
  source.stop(time + seconds + TAIL_SECONDS);
  return source;
}

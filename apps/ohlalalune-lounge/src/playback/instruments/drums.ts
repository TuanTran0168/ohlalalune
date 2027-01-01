/** A drum kit that is played with brushes, and a cajón. */
import { filter, hiss, oscillate, struck, type Studio } from "./studio";

/** What a style can ask for. Every kind of drum has its own answer. */
export type DrumPart = "kick" | "snare" | "hat" | "ride";

/** `loudness` is a share of how loud that part usually is. */
type Hit = (studio: Studio, time: number, loudness: number) => void;
export type Drums = Readonly<Record<DrumPart, Hit>>;

interface Skin {
  /** The pitch falls while the skin comes to rest. */
  from: number;
  to: number;
  seconds: number;
  loudness: number;
}

const skin =
  ({ from, loudness, seconds, to }: Skin): Hit =>
  (studio, time, share) => {
    const tone = oscillate(studio, { shape: "sine", midi: 69 }, time, seconds);
    tone.frequency.setValueAtTime(from, time);
    tone.frequency.exponentialRampToValueAtTime(to, time + seconds * 0.35);
    tone.connect(struck(studio, time, seconds, loudness * share, 0.003)).connect(studio.out);
  };

interface Rattle {
  type: BiquadFilterType;
  frequency: number;
  sharpness: number;
  seconds: number;
  loudness: number;
  rise: number;
}

/** Wires, metal and brushes: noise that is cut short. */
const rattle =
  ({ frequency, loudness, rise, seconds, sharpness, type }: Rattle): Hit =>
  (studio, time, share) => {
    hiss(studio, time, seconds)
      .connect(filter(studio, type, frequency, sharpness))
      .connect(struck(studio, time, seconds, loudness * share, rise))
      .connect(studio.out);
  };

const both =
  (...hits: readonly Hit[]): Hit =>
  (studio, time, share) => {
    for (const hit of hits) hit(studio, time, share);
  };

export const KIT: Drums = {
  kick: skin({ from: 105, to: 47, seconds: 0.28, loudness: 0.3 }),
  snare: both(
    rattle({ type: "bandpass", frequency: 2600, sharpness: 0.5, seconds: 0.19, loudness: 0.085, rise: 0.012 }),
    skin({ from: 215, to: 175, seconds: 0.11, loudness: 0.05 }),
  ),
  hat: rattle({ type: "highpass", frequency: 7600, sharpness: 0.7, seconds: 0.055, loudness: 0.034, rise: 0.002 }),
  ride: rattle({ type: "bandpass", frequency: 6400, sharpness: 1.6, seconds: 0.34, loudness: 0.05, rise: 0.002 }),
};

export const CAJON: Drums = {
  kick: skin({ from: 128, to: 72, seconds: 0.2, loudness: 0.27 }),
  snare: both(
    rattle({ type: "bandpass", frequency: 1700, sharpness: 0.8, seconds: 0.1, loudness: 0.11, rise: 0.002 }),
    skin({ from: 290, to: 240, seconds: 0.06, loudness: 0.06 }),
  ),
  hat: rattle({ type: "bandpass", frequency: 3000, sharpness: 1.2, seconds: 0.035, loudness: 0.04, rise: 0.002 }),
  ride: rattle({ type: "bandpass", frequency: 3400, sharpness: 1.2, seconds: 0.05, loudness: 0.045, rise: 0.002 }),
};

/** Somebody who hums the tune. */
import { clamp } from "@/stage/drawing/numbers";

import type { Note } from "../arrangements";
import type { Voice } from "../voices";
import { frequencyOf, type Studio } from "./studio";

const VOWELS = [
  [850, 1250, 2800],
  [560, 1450, 2700],
  [430, 980, 2650],
  [620, 1100, 2750],
] as const;
const FORMANT_LOUDNESS = [1, 0.55, 0.22] as const;
const FORMANT_SHARPNESS = [6, 9, 11] as const;

/** A melody, when it begins, and how many seconds a beat takes. */
export interface Line {
  melody: readonly Note[];
  firstNote: number;
  beat: number;
}

/** One hummed line: a buzzing source, three formants and a late vibrato. */
export function sing(studio: Studio, voice: Voice, { beat, firstNote, melody }: Line, meter: AudioNode): void {
  const { context, noise, out } = studio;
  const now = context.currentTime;
  const glottis = context.createOscillator();
  const breath = context.createBufferSource();
  const breathLevel = context.createGain();
  const throat = context.createBiquadFilter();
  const envelope = context.createGain();
  const vibrato = context.createOscillator();
  const vibratoDepth = context.createGain();
  glottis.type = "sawtooth";
  throat.type = "lowpass";
  throat.frequency.value = 2100;
  breath.buffer = noise;
  breath.loop = true;
  breathLevel.gain.value = voice.breath;
  vibrato.frequency.value = 5.2;
  vibratoDepth.gain.value = 0;
  envelope.gain.value = 0;
  vibrato.connect(vibratoDepth).connect(glottis.detune);
  glottis.connect(throat);
  breath.connect(breathLevel).connect(throat);
  const formants = FORMANT_LOUDNESS.map((loudness, index) => {
    const filter = context.createBiquadFilter();
    const level = context.createGain();
    filter.type = "bandpass";
    filter.Q.value = FORMANT_SHARPNESS[index] ?? 9;
    filter.frequency.value = VOWELS[0][index] ?? 1000;
    level.gain.value = loudness;
    throat.connect(filter).connect(level).connect(envelope);
    return filter;
  });

  let time = firstNote;
  melody.forEach((note, index) => {
    const seconds = note.beats * beat;
    const start = Math.max(time, now);
    const end = time + seconds;
    time = end;
    // A late guest comes in on the note being sung.
    if (end <= now) return;
    if (note.midi === null) {
      envelope.gain.setTargetAtTime(0, start, 0.05);
      return;
    }
    const pitch = frequencyOf(note.midi + voice.transpose);
    glottis.frequency.setTargetAtTime(pitch, start, 0.038);
    const vowel = VOWELS[(index * 5 + note.midi) % VOWELS.length] ?? VOWELS[0];
    formants.forEach((filter, formant) => {
      const lowest = formant ? 0 : pitch * 1.05;
      filter.frequency.setTargetAtTime(Math.max((vowel[formant] ?? 0) * voice.resonance, lowest), start, 0.06);
    });
    const loudness = 0.34 + clamp((note.midi - 64) / 40, 0, 0.22);
    envelope.gain.setTargetAtTime(loudness, start, 0.05);
    vibratoDepth.gain.setTargetAtTime(0, start, 0.03);
    if (seconds > 0.7) vibratoDepth.gain.setTargetAtTime(voice.vibrato, start + 0.32, 0.22);
    const isPhraseEnd = note.beats >= 1.9 || !melody[index + 1]?.midi;
    const release = Math.max(start, end - (isPhraseEnd ? 0.34 : 0.07));
    envelope.gain.setTargetAtTime(isPhraseEnd ? 0 : loudness * 0.72, release, isPhraseEnd ? 0.12 : 0.03);
  });
  envelope.connect(out);
  envelope.connect(meter);
  for (const source of [glottis, breath, vibrato]) {
    source.start(Math.max(firstNote, now));
    source.stop(time + 1.5);
  }
}

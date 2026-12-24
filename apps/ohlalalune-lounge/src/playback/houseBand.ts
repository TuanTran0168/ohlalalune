import { clamp } from "@/drawing/numbers";
import type { SingerKey } from "@/performers/singer";

import { type Arrangement, CHORDS, type Note } from "./arrangements";
import type { PlaybackSource, PlayerState } from "./playbackSource";
import type { SoundDesk } from "./soundDesk";

/** A man hums an octave lower, and a longer throat resonates lower as well. */
const VOICES: Record<SingerKey, { transpose: number; resonance: number }> = {
  woman: { transpose: 0, resonance: 1 },
  man: { transpose: -12, resonance: 0.84 },
};
const INTRO_BARS = 2;
const PUMP_MILLISECONDS = 120;
/** Longer than one second, the slowest that browsers run a hidden tab. */
const HORIZON_SECONDS = 1.6;
const START_DELAY_SECONDS = 0.12;
const FADE_OUT_SECONDS = 4;
const VOWELS = [
  [850, 1250, 2800],
  [560, 1450, 2700],
  [430, 980, 2650],
  [620, 1100, 2750],
] as const;
const FORMANT_LOUDNESS = [1, 0.55, 0.22] as const;
const FORMANT_SHARPNESS = [6, 9, 11] as const;
/** Above this note the bass moves down an octave. */
const HIGHEST_BASS = 47;
const OCTAVE = 12;

const frequencyOf = (midi: number) => 440 * 2 ** ((midi - 69) / 12);

interface Event {
  time: number;
  play(time: number): void;
}

export interface HouseBandSong {
  arrangement: Arrangement;
  beatsPerMinute: number;
  durationMilliseconds: number;
  /** Without a singer the band plays on its own. */
  singer: SingerKey | null;
}

export const secondsPerRound = ({ arrangement, beatsPerMinute }: HouseBandSong) =>
  ((arrangement.chords.length + INTRO_BARS) * arrangement.beatsPerBar * 60) / beatsPerMinute;

/**
 * Plays a written arrangement with oscillators, repeating it until the song is
 * over. It can start anywhere, so late guests hear what everybody hears.
 */
export class HouseBand implements PlaybackSource {
  readonly state: PlayerState = "playing";
  readonly isFollowingShow = true;
  readonly isWaitingForGuest = false;

  private readonly context: AudioContext;
  private readonly wave: PeriodicWave;
  private readonly analyser: AnalyserNode;
  private readonly samples = new Float32Array(1024);
  private readonly pump = setInterval(() => this.playDue(), PUMP_MILLISECONDS);
  private bus: GainNode | null = null;
  private events: Event[] = [];
  /** When the song began, on the clock of the audio context. */
  private startedAt = 0;

  constructor(
    private readonly desk: SoundDesk,
    private readonly song: HouseBandSong,
  ) {
    this.context = desk.context;
    this.wave = this.context.createPeriodicWave(
      new Float32Array(8),
      new Float32Array([0, 1, 0.46, 0.26, 0.13, 0.08, 0.05, 0.03]),
    );
    this.analyser = this.context.createAnalyser();
    this.analyser.fftSize = this.samples.length;
  }

  get position(): number {
    return (this.context.currentTime - this.startedAt) * 1000;
  }

  get energy(): number {
    this.analyser.getFloatTimeDomainData(this.samples);
    let sum = 0;
    for (const sample of this.samples) sum += sample * sample;
    return clamp(Math.sqrt(sum / this.samples.length) * 6, 0, 1);
  }

  playFrom(position: number): void {
    this.silence(0.05);
    const { context, desk, song } = this;
    const now = context.currentTime;
    this.startedAt = now - position / 1000;
    const bus = context.createGain();
    const endsAt = this.startedAt + song.durationMilliseconds / 1000;
    bus.gain.setValueAtTime(0, now);
    bus.gain.linearRampToValueAtTime(song.arrangement.loudness, now + START_DELAY_SECONDS);
    if (endsAt - FADE_OUT_SECONDS > now) {
      bus.gain.setValueAtTime(song.arrangement.loudness, endsAt - FADE_OUT_SECONDS);
      bus.gain.linearRampToValueAtTime(0, endsAt);
    }
    bus.connect(desk.stage);
    this.bus = bus;

    const round = secondsPerRound(song);
    this.events = [];
    for (let start = this.startedAt; start < endsAt; start += round) {
      if (start + round > now) this.writeRound(start, now, bus);
    }
    this.events = this.events.filter((event) => event.time >= now).sort((first, second) => first.time - second.time);
    this.playDue();
  }

  setVolume(): void {
    // The desk sets the volume of everything that goes through it.
  }

  dispose(): void {
    clearInterval(this.pump);
    this.silence(1);
  }

  private silence(seconds: number): void {
    this.events = [];
    const { bus, context } = this;
    this.bus = null;
    if (!bus) return;
    bus.gain.cancelScheduledValues(context.currentTime);
    bus.gain.setTargetAtTime(0, context.currentTime, seconds / 3);
    setTimeout(() => bus.disconnect(), seconds * 1000 + 200);
  }

  private playDue(): void {
    const horizon = this.context.currentTime + HORIZON_SECONDS;
    while (this.events[0] && this.events[0].time < horizon) {
      const event = this.events.shift();
      event?.play(Math.max(event.time, this.context.currentTime));
    }
  }

  private writeRound(start: number, now: number, bus: GainNode): void {
    const { arrangement, beatsPerMinute, singer } = this.song;
    const beat = 60 / beatsPerMinute;
    const bar = beat * arrangement.beatsPerBar;
    const { chords, melody, style } = arrangement;
    const at = (time: number, play: Event["play"]) => this.events.push({ time, play });
    const bars = [chords[0], chords.at(-2), ...chords];

    bars.forEach((name, index) => {
      if (!name) return;
      const [root, ...upper] = CHORDS[name];
      const low = root > HIGHEST_BASS ? root - OCTAVE : root;
      const barStart = start + index * bar;
      const fullness = index < INTRO_BARS ? 0.8 : 1;
      const isSecondHalf = index >= INTRO_BARS + chords.length / 2;
      const pluck = (beats: number, tone: number, seconds: number, loudness: number, brightness: number) =>
        at(barStart + beats * beat, (time) =>
          this.pluck(time, upper[tone] ?? root, seconds, loudness * fullness, brightness, bus),
        );

      if (style === "bolero") {
        at(barStart, (time) => this.bass(time, low, beat * 1.6, bus));
        at(barStart + beat * 2, (time) => this.bass(time, root > 40 ? root + 7 - OCTAVE : root + 7, beat * 1.2, bus));
        at(barStart + beat * 3, (time) => this.bass(time, low, beat, bus));
        const pattern = [
          [0, 0],
          [0.5, 1],
          [0.75, 2],
          [1, 1],
          [1.5, 2],
          [2, 0],
          [2.5, 1],
          [3, 2],
          [3.5, 1],
        ] as const;
        for (const [beats, tone] of pattern) pluck(beats, tone, 1.1, 0.075, 2600);
        for (const beats of [1, 1.5, 3])
          at(barStart + beats * beat, (time) => this.brush(time, beats === 1.5 ? 0.02 : 0.04, 0.13, bus));
      } else if (style === "waltz") {
        at(barStart, (time) => this.bass(time, low, beat * 2.2, bus));
        for (const beats of [1, 2]) {
          upper.forEach((_, tone) => pluck(beats + tone * 0.02, tone, 1.3, 0.055, 2200));
          at(barStart + beats * beat, (time) => this.brush(time, 0.028, 0.2, bus));
        }
        at(barStart, (time) => this.pluck(time, (upper[2] ?? root) + OCTAVE, 2, 0.04, 3200, bus));
      } else {
        at(barStart, (time) => this.bass(time, low, beat * 3, bus));
        [0, 1, 2, 1, 2, 1, 2, 1].forEach((tone, step) => pluck(step / 2, tone, 1.9, 0.07 + (step % 4 ? 0 : 0.025), 2900));
        if (isSecondHalf) for (const beats of [1, 3]) at(barStart + beats * beat, (time) => this.brush(time, 0.045, 0.3, bus));
      }
      if (isSecondHalf || style === "waltz") at(barStart, (time) => this.strings(time, upper, bar, bus));
    });

    // Two bars hint at the tune before the singer comes in.
    let hint = start;
    for (const note of melody.slice(0, 4)) {
      at(hint, (time) => this.pluck(time, note.midi + OCTAVE, 1.8, 0.06, 3600, bus));
      hint += note.beats * beat;
    }
    const firstNote = start + INTRO_BARS * bar;
    if (singer) {
      const time = Math.max(firstNote, now);
      at(time, () => this.sing(VOICES[singer], melody, firstNote, beat, bus));
      return;
    }
    let time = firstNote;
    for (const note of melody) {
      at(time, (when) => this.pluck(when, note.midi, note.beats * beat + 0.6, 0.11, 3400, bus));
      time += note.beats * beat;
    }
  }

  private pluck(time: number, midi: number, seconds: number, loudness: number, brightness: number, destination: AudioNode): void {
    const { context } = this;
    const envelope = context.createGain();
    const tone = context.createBiquadFilter();
    tone.type = "lowpass";
    tone.frequency.setValueAtTime(brightness, time);
    tone.frequency.exponentialRampToValueAtTime(Math.max(300, brightness * 0.22), time + seconds);
    envelope.gain.setValueAtTime(0, time);
    envelope.gain.linearRampToValueAtTime(loudness, time + 0.006);
    envelope.gain.exponentialRampToValueAtTime(0.0004, time + seconds);
    for (const cents of [-4, 4]) {
      const string = context.createOscillator();
      string.setPeriodicWave(this.wave);
      string.frequency.value = frequencyOf(midi);
      string.detune.value = cents;
      string.connect(tone);
      string.start(time);
      string.stop(time + seconds + 0.05);
    }
    tone.connect(envelope).connect(destination);
  }

  private bass(time: number, midi: number, seconds: number, destination: AudioNode): void {
    const { context } = this;
    const string = context.createOscillator();
    const envelope = context.createGain();
    const tone = context.createBiquadFilter();
    string.type = "triangle";
    string.frequency.value = frequencyOf(midi);
    tone.type = "lowpass";
    tone.frequency.value = 520;
    envelope.gain.setValueAtTime(0, time);
    envelope.gain.linearRampToValueAtTime(0.36, time + 0.015);
    envelope.gain.exponentialRampToValueAtTime(0.001, time + seconds);
    string.connect(tone).connect(envelope).connect(destination);
    string.start(time);
    string.stop(time + seconds + 0.05);
  }

  private brush(time: number, loudness: number, seconds: number, destination: AudioNode): void {
    const { context } = this;
    const source = context.createBufferSource();
    const tone = context.createBiquadFilter();
    const envelope = context.createGain();
    source.buffer = this.desk.noise;
    tone.type = "bandpass";
    tone.frequency.value = 5200;
    tone.Q.value = 0.7;
    envelope.gain.setValueAtTime(0, time);
    envelope.gain.linearRampToValueAtTime(loudness, time + seconds * 0.25);
    envelope.gain.exponentialRampToValueAtTime(0.0005, time + seconds);
    source.connect(tone).connect(envelope).connect(destination);
    source.start(time, time % 1);
    source.stop(time + seconds + 0.05);
  }

  private strings(time: number, chord: readonly number[], seconds: number, destination: AudioNode): void {
    const { context } = this;
    const envelope = context.createGain();
    const tone = context.createBiquadFilter();
    tone.type = "lowpass";
    tone.frequency.value = 1300;
    envelope.gain.setValueAtTime(0, time);
    envelope.gain.linearRampToValueAtTime(0.022, time + seconds * 0.4);
    envelope.gain.linearRampToValueAtTime(0, time + seconds * 1.15);
    for (const midi of chord) {
      for (const cents of [-7, 6]) {
        const string = context.createOscillator();
        string.type = "sawtooth";
        string.frequency.value = frequencyOf(midi);
        string.detune.value = cents;
        string.connect(tone);
        string.start(time);
        string.stop(time + seconds * 1.2);
      }
    }
    tone.connect(envelope).connect(destination);
  }

  /** One hummed line: a buzzing source, three formants and a late vibrato. */
  private sing(
    { resonance, transpose }: (typeof VOICES)[SingerKey],
    melody: readonly Note[],
    firstNote: number,
    beat: number,
    destination: AudioNode,
  ): void {
    const { context } = this;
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
    breath.buffer = this.desk.noise;
    breath.loop = true;
    breathLevel.gain.value = 0.035;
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
      const pitch = frequencyOf(note.midi + transpose);
      glottis.frequency.setTargetAtTime(pitch, start, 0.038);
      const vowel = VOWELS[(index * 5 + note.midi) % VOWELS.length] ?? VOWELS[0];
      formants.forEach((filter, formant) => {
        const lowest = formant ? 0 : pitch * 1.05;
        filter.frequency.setTargetAtTime(Math.max((vowel[formant] ?? 0) * resonance, lowest), start, 0.06);
      });
      const loudness = 0.34 + clamp((note.midi - 64) / 40, 0, 0.22);
      envelope.gain.setTargetAtTime(loudness, start, 0.05);
      vibratoDepth.gain.setTargetAtTime(0, start, 0.03);
      if (seconds > 0.7) vibratoDepth.gain.setTargetAtTime(26, start + 0.32, 0.22);
      const isPhraseEnd = note.beats >= 1.9 || index === melody.length - 1;
      const release = Math.max(start, end - (isPhraseEnd ? 0.34 : 0.07));
      envelope.gain.setTargetAtTime(isPhraseEnd ? 0 : loudness * 0.72, release, isPhraseEnd ? 0.12 : 0.03);
    });
    envelope.connect(destination);
    envelope.connect(this.analyser);
    for (const source of [glottis, breath, vibrato]) {
      source.start(Math.max(firstNote, now));
      source.stop(time + 1.5);
    }
  }
}

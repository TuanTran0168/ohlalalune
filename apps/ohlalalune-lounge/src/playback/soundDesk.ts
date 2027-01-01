import type { Scene } from "@ohlalalune/contracts";

import { clamp } from "@/stage/drawing/numbers";
import { createRandom } from "@/stage/drawing/random";

import { GUEST_SOUNDS, type GuestSound, writeClap } from "./guestSounds";
import { inPieces } from "./inPieces";

type AmbienceKey = Scene["ambienceKey"];

interface Ambience {
  /** Wind, rain or water: noise through a filter. */
  noise: { type: BiquadFilterType; frequency: number; sharpness: number; loudness: number; swellSeconds: number };
  /** How much the guests' murmur is heard. */
  murmur: number;
}

const AMBIENCES: Record<AmbienceKey, Ambience> = {
  murmuring_guests: { noise: { type: "lowpass", frequency: 300, sharpness: 0.3, loudness: 0.02, swellSeconds: 9 }, murmur: 1 },
  river_night: { noise: { type: "lowpass", frequency: 520, sharpness: 0.6, loudness: 0.16, swellSeconds: 5 }, murmur: 0.55 },
  pine_wind: { noise: { type: "bandpass", frequency: 620, sharpness: 0.5, loudness: 0.17, swellSeconds: 7 }, murmur: 0.45 },
  city_rain: { noise: { type: "bandpass", frequency: 2400, sharpness: 0.4, loudness: 0.12, swellSeconds: 12 }, murmur: 0.5 },
  night_street: { noise: { type: "bandpass", frequency: 900, sharpness: 0.3, loudness: 0.05, swellSeconds: 8 }, murmur: 0.8 },
  bar_counter: { noise: { type: "lowpass", frequency: 240, sharpness: 0.3, loudness: 0.02, swellSeconds: 9 }, murmur: 0.95 },
  sea_waves: { noise: { type: "lowpass", frequency: 760, sharpness: 0.4, loudness: 0.2, swellSeconds: 6 }, murmur: 0.45 },
};

const OUTSIDE_CUTOFF = 260;
const INSIDE_CUTOFF = 15_000;
const MURMUR_SECONDS = 14;
const MURMUR_SAMPLE_RATE = 22_050;
const TALKERS = 18;
const APPLAUSE_SECONDS = 7;
const CLAPS_IN_APPLAUSE = 2_600;
/** Applause that overlaps more than this is only noise. */
const SHORTEST_APPLAUSE_GAP = 1.2;

/** What a guest can set, from 0 to 1. */
export interface Volumes {
  /** What is played on stage. */
  music: number;
  /** Rain, voices, glasses and applause. */
  room: number;
}

export const FULL_VOLUMES: Volumes = { music: 1, room: 1 };

/** Ears hear in proportions: without this the lower half of a slider does nothing. */
const gainOf = (volume: number) => volume ** 2;

/** The mixing desk: every sound except YouTube's own player goes through it. */
export class SoundDesk {
  readonly context = new AudioContext();
  /** What is played on stage. */
  readonly stage: GainNode;
  readonly reverb: GainNode;
  readonly noise: AudioBuffer;

  private readonly master: GainNode;
  private readonly door: BiquadFilterNode;
  private readonly crowd: GainNode;
  private readonly weather: GainNode;
  /** What people in the room do, and its echo. */
  private readonly room: GainNode;
  private readonly roomEcho: GainNode;
  /** Rain and wind do not come through the door. */
  private readonly air: GainNode;
  /** Missing for a moment after the guest came in. */
  private applauseBuffer: AudioBuffer | null = null;
  private readonly random = createRandom(2024);
  private weatherSources: AudioScheduledSourceNode[] = [];
  private ambience: Ambience = AMBIENCES.murmuring_guests;
  private lastApplauseAt = Number.NEGATIVE_INFINITY;

  constructor() {
    const { context } = this;
    this.master = context.createGain();
    const limiter = context.createDynamicsCompressor();
    limiter.threshold.value = -10;
    limiter.ratio.value = 6;
    this.master.connect(limiter).connect(context.destination);

    this.door = context.createBiquadFilter();
    this.door.type = "lowpass";
    this.door.frequency.value = OUTSIDE_CUTOFF;
    this.door.connect(this.master);

    this.reverb = context.createGain();
    this.reverb.gain.value = 0.5;
    const convolver = context.createConvolver();
    convolver.buffer = this.roomImpulse(1.9);
    this.reverb.connect(convolver).connect(this.door);

    this.stage = context.createGain();
    this.stage.connect(this.door);
    const stageSend = context.createGain();
    stageSend.gain.value = 0.35;
    this.stage.connect(stageSend).connect(this.reverb);

    this.noise = this.noiseBuffer(2);
    this.room = context.createGain();
    this.room.connect(this.door);
    this.roomEcho = context.createGain();
    this.roomEcho.connect(this.reverb);
    this.air = context.createGain();
    this.air.connect(this.master);
    this.crowd = this.quiet(this.room);
    this.weather = this.quiet(this.air);
    void this.rehearse();
  }

  /** Takes too long for the click that opens the door. */
  private async rehearse(): Promise<void> {
    this.applauseBuffer = await inPieces(this.clapBuffer(APPLAUSE_SECONDS, CLAPS_IN_APPLAUSE));
    await this.startMurmur();
  }

  /** Browsers only allow sound after the guest did something. */
  async wake(): Promise<void> {
    await this.context.resume();
  }

  setAmbience(key: AmbienceKey): void {
    this.ambience = AMBIENCES[key];
    const { noise } = this.ambience;
    const { context } = this;
    for (const source of this.weatherSources) source.stop();
    const wind = context.createBufferSource();
    wind.buffer = this.noise;
    wind.loop = true;
    const tone = context.createBiquadFilter();
    tone.type = noise.type;
    tone.frequency.value = noise.frequency;
    tone.Q.value = noise.sharpness;
    const swell = context.createOscillator();
    swell.frequency.value = 1 / noise.swellSeconds;
    const depth = context.createGain();
    depth.gain.value = noise.frequency * 0.25;
    swell.connect(depth).connect(tone.frequency);
    wind.connect(tone).connect(this.weather);
    wind.start();
    swell.start();
    this.weatherSources = [wind, swell];
    this.weather.gain.setTargetAtTime(noise.loudness, context.currentTime, 0.6);
  }

  /** The street gets quieter and the room clearer while walking in. */
  enterRoom(isOutdoor: boolean): void {
    const time = this.context.currentTime;
    this.door.frequency.setTargetAtTime(INSIDE_CUTOFF, time + 1, 0.5);
    this.weather.gain.setTargetAtTime(this.ambience.noise.loudness * (isOutdoor ? 0.7 : 0.15), time + 0.6, 0.7);
  }

  /** The door falls shut behind the guest, and the room is heard through it. */
  leaveRoom(seconds: number): void {
    this.door.frequency.setTargetAtTime(OUTSIDE_CUTOFF, this.context.currentTime + seconds * 0.4, seconds * 0.2);
  }

  setCrowd(level: number, seconds: number): void {
    this.crowd.gain.setTargetAtTime(level * this.ambience.murmur, this.context.currentTime, seconds / 3);
  }

  applaud(loudness: number, seconds: number): void {
    const { context } = this;
    const time = context.currentTime;
    if (!this.applauseBuffer || time - this.lastApplauseAt < SHORTEST_APPLAUSE_GAP) return;
    this.lastApplauseAt = time;
    const source = context.createBufferSource();
    source.buffer = this.applauseBuffer;
    const level = context.createGain();
    level.gain.value = clamp(loudness, 0, 1) * 0.8;
    level.gain.setTargetAtTime(0, time + seconds * 0.75, seconds * 0.12);
    const send = context.createGain();
    send.gain.value = 0.3;
    source.connect(level).connect(this.room);
    level.connect(send).connect(this.roomEcho);
    source.start(0, loudness < 0.4 ? 1 : 0);
  }

  /** Something that one guest does, now or in a moment. */
  play(sound: GuestSound, afterSeconds = 0): void {
    const { context, noise, random, room: out, roomEcho: echo } = this;
    GUEST_SOUNDS[sound]({ context, noise, random, out, echo }, context.currentTime + afterSeconds);
  }

  setMuted(isMuted: boolean): void {
    this.master.gain.setTargetAtTime(isMuted ? 0 : 1, this.context.currentTime, 0.05);
  }

  setVolumes({ music, room }: Volumes): void {
    const time = this.context.currentTime;
    this.stage.gain.setTargetAtTime(gainOf(music), time, 0.05);
    for (const node of [this.room, this.roomEcho, this.air]) node.gain.setTargetAtTime(gainOf(room), time, 0.05);
  }

  dispose(): void {
    void this.context.close();
  }

  private quiet(destination: AudioNode): GainNode {
    const level = this.context.createGain();
    level.gain.value = 0;
    level.connect(destination);
    return level;
  }

  private noiseBuffer(seconds: number): AudioBuffer {
    const { sampleRate } = this.context;
    const buffer = this.context.createBuffer(1, sampleRate * seconds, sampleRate);
    const samples = buffer.getChannelData(0);
    for (let index = 0; index < samples.length; index += 1) samples[index] = this.random() * 2 - 1;
    return buffer;
  }

  private roomImpulse(seconds: number): AudioBuffer {
    const { sampleRate } = this.context;
    const length = Math.floor(sampleRate * seconds);
    const buffer = this.context.createBuffer(2, length, sampleRate);
    for (let channel = 0; channel < 2; channel += 1) {
      const samples = buffer.getChannelData(channel);
      let smoothed = 0;
      for (let index = 0; index < length; index += 1) {
        const age = index / length;
        smoothed += (this.random() * 2 - 1 - smoothed) * (0.75 - age * 0.6);
        samples[index] = smoothed * (1 - age) ** 2.6;
      }
    }
    return buffer;
  }

  private *clapBuffer(seconds: number, claps: number): Generator<undefined, AudioBuffer> {
    const { random } = this;
    const { sampleRate } = this.context;
    const buffer = this.context.createBuffer(2, sampleRate * seconds, sampleRate);
    const left = buffer.getChannelData(0);
    const right = buffer.getChannelData(1);
    for (let clap = 0; clap < claps; clap += 1) {
      const position = random();
      const density = Math.min(1, position * 9) * (1 - position) ** 0.8;
      if (random() > density) continue;
      yield;
      const start = Math.floor(position * (seconds - 0.1) * sampleRate);
      const tone = 900 + random() * 1500;
      const loudness = 0.05 + random() * 0.12;
      const side = random();
      writeClap(sampleRate, tone, random, (index, output) => {
        left[start + index] = (left[start + index] ?? 0) + output * loudness * (1 - side * 0.7);
        right[start + index] = (right[start + index] ?? 0) + output * loudness * (0.3 + side * 0.7);
      });
    }
    return buffer;
  }

  /** Voices without words, rendered once and then looped. */
  private async startMurmur(): Promise<void> {
    const buffer = await (await inPieces(this.murmur())).startRendering();
    if (this.context.state === "closed") return;
    const loop = this.context.createBufferSource();
    loop.buffer = buffer;
    loop.loop = true;
    loop.connect(this.crowd);
    loop.start();
  }

  private *murmur(): Generator<undefined, OfflineAudioContext> {
    const { random } = this;
    const offline = new OfflineAudioContext(1, MURMUR_SAMPLE_RATE * MURMUR_SECONDS, MURMUR_SAMPLE_RATE);
    const sum = offline.createBiquadFilter();
    sum.type = "lowpass";
    sum.frequency.value = 1500;
    sum.connect(offline.destination);
    for (let talker = 0; talker < TALKERS; talker += 1) {
      yield;
      const voice = offline.createOscillator();
      const level = offline.createGain();
      const pitch = 95 + random() * 130;
      voice.type = "sawtooth";
      level.gain.value = 0;
      for (let time = random() * 1.5; time < MURMUR_SECONDS - 0.7;) {
        if (random() < 0.13) {
          level.gain.setTargetAtTime(0, time, 0.05);
          time += 0.5 + random() * 1.8;
          continue;
        }
        voice.frequency.setTargetAtTime(pitch * (0.85 + random() * 0.4), time, 0.04);
        level.gain.setTargetAtTime(0.02 + random() * 0.06, time, 0.03);
        level.gain.setTargetAtTime(0.008, time + 0.1, 0.04);
        time += 0.13 + random() * 0.13;
      }
      level.gain.setTargetAtTime(0, MURMUR_SECONDS - 0.6, 0.1);
      for (const [center, sharpness] of [
        [380 + random() * 380, 5],
        [1000 + random() * 900, 7],
      ] as const) {
        const formant = offline.createBiquadFilter();
        formant.type = "bandpass";
        formant.frequency.value = center;
        formant.Q.value = sharpness;
        voice.connect(formant).connect(level);
      }
      level.connect(sum);
      voice.start();
    }
    return offline;
  }
}

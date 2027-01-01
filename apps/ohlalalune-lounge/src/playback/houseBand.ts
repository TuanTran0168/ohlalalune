import { clamp } from "@/stage/drawing/numbers";

import { type Ensemble, gather } from "./ensemble";
import type { Studio } from "./instruments/studio";
import type { PlaybackSource, PlayerState } from "./playbackSource";
import { type Event, type HouseBandSong, Round, secondsPerRound } from "./round";
import type { SoundDesk } from "./soundDesk";

const PUMP_MILLISECONDS = 120;
/** Longer than one second, the slowest that browsers run a hidden tab. */
const HORIZON_SECONDS = 1.6;
const START_DELAY_SECONDS = 0.12;
const FADE_OUT_SECONDS = 4;

/**
 * Plays a written arrangement with oscillators, repeating it until the song is
 * over. It can start anywhere, so late guests hear what everybody hears.
 */
export class HouseBand implements PlaybackSource {
  readonly state: PlayerState = "playing";
  readonly isFollowingShow = true;
  readonly isWaitingForGuest = false;
  readonly isStarved = false;
  readonly canMissMouse = false;

  private readonly context: AudioContext;
  private readonly ensemble: Ensemble;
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
    this.ensemble = gather(song.lineUp);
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
    const { context, desk, ensemble, song } = this;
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

    const studio: Studio = { context, noise: desk.noise, out: bus };
    const seconds = secondsPerRound(song);
    const events: Event[] = [];
    for (let number = 0; this.startedAt + number * seconds < endsAt; number += 1) {
      const start = this.startedAt + number * seconds;
      if (start + seconds > now)
        events.push(...new Round({ song, ensemble, studio, number, start, meter: this.analyser }).events);
    }
    this.events = events
      .filter(({ hasLateEntry, time }) => hasLateEntry || time >= now)
      .sort((first, second) => first.time - second.time);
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
}

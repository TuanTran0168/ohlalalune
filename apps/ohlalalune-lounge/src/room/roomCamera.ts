import type { CueSegment, Performance, RoomPulse, StageContent, StageCue } from "@ohlalalune/contracts";

import { parseColor } from "@/drawing/color";
import { clamp } from "@/drawing/numbers";
import { findScenery } from "@/sceneries";
import { findStaging, type StagingMode } from "@/stagings";

import { toSeconds } from "./frame";
import { arrange, type Layout, type StagePlaces } from "./layout";
import { advanceMood, createMood, type Mood, type MoodInput } from "./mood";
import { createOwnTable, sip } from "./ownTable";
import { type Place, RoomPainter } from "./roomPainter";

const ARRIVAL_VEIL_SECONDS = 1.6;
const BLACKOUT_VEIL = 0.55;
const BLACKOUT_SECONDS = 2.5;
const VEIL_FADE_PER_SECOND = 0.6;
/** One clap is felt for about this long. */
const OWN_CLAP_FADE_PER_SECOND = 0.35;
const OWN_CLAP = 0.22;
const HOUSE_LIGHT_FALLBACK = "#ffb56b";

/** What is true at this moment. The camera only looks at it. */
export interface Scene {
  cue: StageCue;
  content: StageContent;
  segment: CueSegment;
  performance: Performance | null;
  stagingMode: StagingMode | undefined;
  serverNow: number;
  deltaSeconds: number;
  pulse: RoomPulse;
  /** How loud the music is, from 0 to 1; `null` when it cannot be measured. */
  energy: number | null;
  blendedVideo: HTMLVideoElement | null;
}

/** What one guest sees: the room, darkness between places, and their own table. */
export class RoomCamera {
  private readonly painter: RoomPainter;
  private readonly ownTable = createOwnTable();
  private readonly startedAt = performance.now();
  private mood: Mood | null = null;
  private veil = 0;
  private ownClapping = 0;

  constructor(canvas: HTMLCanvasElement) {
    this.painter = new RoomPainter(canvas);
  }

  get layout(): Layout {
    return this.painter.layout;
  }

  resize(width: number, height: number, mayHaveTwoRows = false): void {
    this.painter.resize(width, height, mayHaveTwoRows);
  }

  /** Returns true when the guest arrives somewhere else. */
  moveTo(place: Place): boolean {
    return this.painter.moveTo(place);
  }

  /** The eyes open slowly in a new place. */
  close(): void {
    this.veil = 1;
  }

  clap(): void {
    this.ownClapping = Math.min(1, this.ownClapping + OWN_CLAP);
  }

  sip(serverNow: number): boolean {
    return sip(this.ownTable, toSeconds(serverNow));
  }

  lightPhone(isLit: boolean): void {
    this.ownTable.isPhoneLit = isLit;
  }

  tossOwnFlower(serverNow: number): void {
    this.painter.flowers.tossOwn(toSeconds(serverNow));
  }

  receiveFlowers(count: number, thrownAt: number): void {
    this.painter.flowers.receive(count, thrownAt);
  }

  places(stagingMode: StagingMode | undefined): StagePlaces {
    return arrange(this.layout, findStaging(stagingMode).arrangement);
  }

  /** `walked` goes from 0 to 1, or is `null` for a guest who still stands outside. */
  drawEntrance(now: number, walked: number | null): void {
    const seconds = (now - this.startedAt) / 1000;
    const veil = walked === null ? 1 - clamp(seconds / ARRIVAL_VEIL_SECONDS, 0, 1) : clamp(walked * 2 - 1, 0, 1);
    this.painter.drawEntrance(seconds, clamp(walked ?? 0, 0, 1), veil);
  }

  drawRoom(scene: Scene): void {
    const { content, cue, deltaSeconds, pulse, segment, serverNow, stagingMode } = scene;
    const { gestures } = pulse;
    this.ownClapping = Math.max(0, this.ownClapping - OWN_CLAP_FADE_PER_SECOND * deltaSeconds);
    const input: MoodInput = {
      segment,
      performance: scene.performance,
      hasSinger: findStaging(stagingMode).hasSinger,
      houseLight: findScenery(cue.sceneryKey).houseLight,
      accent: parseColor(content.scenes[cue.sceneryKey]?.accentColor ?? HOUSE_LIGHT_FALLBACK),
      serverNow,
      deltaSeconds,
      energy: scene.energy ?? this.hum(),
      clapping: Math.max(this.ownClapping, gestures.clap?.rate ?? 0, gestures.cheer?.rate ?? 0),
      phones: gestures.phone_light?.share ?? 0,
      swaying: gestures.sway?.share ?? 0,
    };
    this.mood ??= createMood(input);
    advanceMood(this.mood, input);

    const sinceStart = (serverNow - segment.startsAtMilliseconds) / 1000;
    const blackout = segment.kind === "blackout" ? BLACKOUT_VEIL * clamp(sinceStart / BLACKOUT_SECONDS, 0, 1) : 0;
    this.veil = Math.max(blackout, this.veil - VEIL_FADE_PER_SECOND * deltaSeconds);
    this.painter.drawRoom({
      mood: this.mood,
      places: this.places(stagingMode),
      seconds: toSeconds(serverNow),
      ownTable: this.ownTable,
      veil: this.veil,
      isScreenVisible: segment.kind === "song",
      blendedVideo: scene.blendedVideo,
    });
  }

  /** The sound of a YouTube player cannot be measured, so the singer hums along. */
  private hum(): number {
    return this.mood ? 0.3 * Math.abs(Math.sin(this.mood.beat * Math.PI * 0.5)) : 0;
  }
}

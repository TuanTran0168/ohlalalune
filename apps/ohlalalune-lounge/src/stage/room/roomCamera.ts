import type { CueSegment, Performance, StageContent, StageCue, TableView } from "@ohlalalune/contracts";

import type { GestureKey } from "@/live/evening";
import { parseColor } from "@/stage/drawing/color";
import { clamp } from "@/stage/drawing/numbers";
import { findScenery } from "@/stage/sceneries";

import { toSeconds } from "./frame";
import { arrange, type Layout, type StagePlaces } from "./layout";
import { advanceMood, createMood, type Mood, type MoodInput } from "./mood";
import type { MoveKey } from "./moves";
import { MovingPlaces } from "./movingPlaces";
import type { OthersPart } from "./otherGuests";
import { createOwnTable, isEmpty, sip } from "./ownTable";
import { type Place, RoomPainter } from "./roomPainter";
import { findStaging, type StagingMode } from "./staging";
import { Tablemates } from "./tablemates";

const ARRIVAL_VEIL_SECONDS = 1.6;
const BLACKOUT_VEIL = 0.55;
const BLACKOUT_SECONDS = 2.5;
const VEIL_FADE_PER_SECOND = 0.6;
const HOUSE_LIGHT_FALLBACK = "#ffb56b";

/** What is true at this moment. The camera only looks at it. */
export interface Scene {
  cue: StageCue;
  content: StageContent;
  segment: CueSegment;
  performance: Performance | null;
  stagingMode: StagingMode | undefined;
  /** The guest would rather see the singer than a large video. */
  isSingerFirst?: boolean;
  serverNow: number;
  deltaSeconds: number;
  /** A poster: a picture that no other follows. */
  isStill?: boolean;
  others: OthersPart;
  /** How loud the music is, from 0 to 1; `null` when it cannot be measured. */
  energy: number | null;
  blendedVideo: HTMLVideoElement | null;
}

/** What one guest sees: the room, darkness between places, and their own table. */
export class RoomCamera {
  private readonly painter: RoomPainter;
  private readonly ownTable = createOwnTable();
  private readonly movingPlaces = new MovingPlaces();
  private readonly tablemates = new Tablemates();
  private readonly startedAt = performance.now();
  private mood: Mood | null = null;
  private veil = 0;

  constructor(canvas: HTMLCanvasElement) {
    this.painter = new RoomPainter(canvas);
  }

  dispose(): void {
    this.painter.dispose();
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

  sit(table: TableView | null, guestId: string | null, serverNow: number): void {
    this.tablemates.sit(table, guestId, toSeconds(serverNow));
  }

  /** The guest sees their own hands at once. */
  move(key: MoveKey, serverNow: number): void {
    const seconds = toSeconds(serverNow);
    this.tablemates.move(key, seconds);
    if (key === "toss_flower") this.painter.flowers.tossOwn(seconds);
  }

  hold(key: GestureKey, isActive: boolean): void {
    this.tablemates.hold(key, isActive);
  }

  moveMate(guestId: string, key: GestureKey, serverNow: number): void {
    this.tablemates.moveMate(guestId, key, toSeconds(serverNow));
  }

  /** Tells whether the guest drinks, and whether that was the last of the glass. */
  sip(serverNow: number): "nothing" | "sip" | "last_sip" {
    if (!sip(this.ownTable, toSeconds(serverNow))) return "nothing";
    return isEmpty(this.ownTable) ? "last_sip" : "sip";
  }

  receiveFlowers(count: number, thrownAt: number): void {
    this.painter.flowers.receive(count, thrownAt);
  }

  places(stagingMode: StagingMode | undefined, isSingerFirst = false): StagePlaces {
    return arrange(this.layout, findStaging(stagingMode, isSingerFirst).arrangement);
  }

  /** `walked` goes from 0 to 1, or is `null` for a guest who still stands outside. */
  drawEntrance(now: number, walked: number | null): void {
    const seconds = (now - this.startedAt) / 1000;
    const veil = walked === null ? 1 - clamp(seconds / ARRIVAL_VEIL_SECONDS, 0, 1) : clamp(walked * 2 - 1, 0, 1);
    this.painter.drawEntrance(seconds, clamp(walked ?? 0, 0, 1), veil);
  }

  drawRoom(scene: Scene): void {
    const { content, cue, deltaSeconds, isSingerFirst, isStill = false, others, segment, serverNow, stagingMode } = scene;
    const places = this.places(stagingMode, isSingerFirst);
    const input: MoodInput = {
      segment,
      performance: scene.performance,
      hasSinger: findStaging(stagingMode, isSingerFirst).hasSinger,
      hasBand: places.band !== null,
      hasScreen: segment.kind === "song" && places.screen !== null,
      houseLight: findScenery(cue.sceneryKey).houseLight,
      accent: parseColor(content.scenes[cue.sceneryKey]?.accentColor ?? HOUSE_LIGHT_FALLBACK),
      serverNow,
      deltaSeconds,
      energy: scene.energy ?? this.hum(),
      clapping: Math.max(others.clapping, others.cheering),
      phones: others.phones,
      swaying: others.swaying,
    };
    this.mood ??= createMood(input);
    advanceMood(this.mood, input);

    const sinceStart = (serverNow - segment.startsAtMilliseconds) / 1000;
    const blackout = segment.kind === "blackout" ? BLACKOUT_VEIL * clamp(sinceStart / BLACKOUT_SECONDS, 0, 1) : 0;
    this.veil = Math.max(blackout, this.veil - VEIL_FADE_PER_SECOND * deltaSeconds);
    this.painter.drawRoom({
      mood: this.mood,
      places: this.movingPlaces.follow(places, this.mood, this.layout, deltaSeconds),
      seconds: toSeconds(serverNow),
      deltaSeconds,
      isStill,
      ownTable: this.ownTable,
      tablemates: this.tablemates,
      veil: this.veil,
      blendedVideo: scene.blendedVideo,
    });
  }

  /** The sound of a YouTube player cannot be measured, so the singer hums along. */
  private hum(): number {
    return this.mood ? 0.3 * Math.abs(Math.sin(this.mood.beat * Math.PI * 0.5)) : 0;
  }
}

import type { CueSegment, Performance, StageContent, StageCue, TableView } from "@ohlalalune/contracts";

import type { GestureKey } from "@/live/evening";
import { parseColor } from "@/stage/drawing/color";
import { clamp } from "@/stage/drawing/numbers";
import { findScenery } from "@/stage/sceneries";

import { toSeconds } from "./frame";
import { arrange, type Layout, type Rectangle, type StagePlaces } from "./layout";
import { advanceMood, createMood, type Mood, type MoodInput } from "./mood";
import type { MoveKey } from "./moves";
import { MovingPlaces } from "./movingPlaces";
import type { OthersPart } from "./otherGuests";
import { createOwnTable, isEmpty, sip } from "./ownTable";
import { type Place, RoomPainter } from "./roomPainter";
import { findStaging, type StagingMode } from "./staging";
import { Tablemates } from "./tablemates";
import { AT_THE_TABLE, type Eyes, sittingDown, type WayOut } from "./walk";

const ARRIVAL_VEIL_SECONDS = 1.6;
/** Whoever comes from another room has just been in the dark between them. */
const NEXT_DOOR_VEIL_SECONDS = 0.5;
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
  /** Missing for a guest who stays. */
  wayOut?: WayOut | null;
}

/** Where a rectangle of the room is for somebody who looks at it with these eyes. */
const seenWith = ({ x, y, zoom }: Eyes, area: Rectangle): Rectangle => ({
  x: area.x * zoom + x,
  y: area.y * zoom + y,
  width: area.width * zoom,
  height: area.height * zoom,
});

/** What one guest sees: the room, darkness between places, and their own table. */
export class RoomCamera {
  private readonly painter: RoomPainter;
  private readonly ownTable = createOwnTable();
  private readonly movingPlaces = new MovingPlaces();
  private readonly tablemates = new Tablemates();
  private readonly startedAt = performance.now();
  private mood: Mood | null = null;
  private veil = 0;
  /** Missing for a guest who sits. */
  private secondsSinceArrival: number | null = null;

  constructor(canvas: HTMLCanvasElement) {
    this.painter = new RoomPainter(canvas);
  }

  dispose(): void {
    this.painter.dispose();
  }

  get prefersStillness(): boolean {
    return this.painter.prefersStillness;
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

  /** Whoever walks in finds their chair, and sits down. */
  arrive(): void {
    this.close();
    if (!this.prefersStillness) this.secondsSinceArrival = 0;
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
  drawEntrance(now: number, walked: number | null, isFromNextDoor = false): void {
    const seconds = (now - this.startedAt) / 1000;
    const opened = clamp(seconds / (isFromNextDoor ? NEXT_DOOR_VEIL_SECONDS : ARRIVAL_VEIL_SECONDS), 0, 1);
    const veil = Math.max(1 - opened, clamp((walked ?? 0) * 2 - 1, 0, 1));
    this.painter.drawEntrance(seconds, clamp(walked ?? 0, 0, 1), veil);
  }

  /** Returns where the guest sees the screen, and nothing when it is out of sight. */
  drawRoom(scene: Scene): Rectangle | null {
    const {
      content,
      cue,
      deltaSeconds,
      isSingerFirst,
      isStill = false,
      others,
      segment,
      serverNow,
      stagingMode,
      wayOut = null,
    } = scene;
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
    const moving = this.movingPlaces.follow(places, this.mood, this.layout, deltaSeconds);
    const eyes = wayOut?.room ?? this.eyesAfter(deltaSeconds);
    if (wayOut?.hasTurned) {
      this.painter.drawWayOut(wayOut);
      return null;
    }
    this.painter.drawRoom({
      mood: this.mood,
      places: moving,
      eyes,
      seconds: toSeconds(serverNow),
      deltaSeconds,
      isStill,
      ownTable: this.ownTable,
      tablemates: this.tablemates,
      veil: this.veil,
      blendedVideo: scene.blendedVideo,
    });
    if (wayOut) this.painter.drawWayOut(wayOut);
    return moving.screen && seenWith(eyes, moving.screen);
  }

  private eyesAfter(deltaSeconds: number): Eyes {
    if (this.secondsSinceArrival === null) return AT_THE_TABLE;
    this.secondsSinceArrival += deltaSeconds;
    const eyes = sittingDown(this.secondsSinceArrival, this.layout);
    if (eyes === AT_THE_TABLE) this.secondsSinceArrival = null;
    return eyes;
  }

  /** The sound of a YouTube player cannot be measured, so the singer hums along. */
  private hum(): number {
    return this.mood ? 0.3 * Math.abs(Math.sin(this.mood.beat * Math.PI * 0.5)) : 0;
  }
}

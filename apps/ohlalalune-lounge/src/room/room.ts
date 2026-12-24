import type { CueSegment, Performance, RoomPulse } from "@ohlalalune/contracts";

import { parseColor } from "@/drawing/color";
import { clamp } from "@/drawing/numbers";
import { segmentAt } from "@/live/cue";
import { Store } from "@/live/store";
import type { GestureKey, Visit } from "@/live/visit";
import { Performer, type PerformerState } from "@/playback/performer";
import { SoundDesk } from "@/playback/soundDesk";
import { findScenery, isOutdoor } from "@/sceneries";
import { findStaging, type StagingMode } from "@/stagings";

import { toSeconds } from "./frame";
import { arrange, type Layout, type Rectangle, type StagePlaces } from "./layout";
import { advanceMood, createMood, type Mood, type MoodInput } from "./mood";
import { createOwnTable, sip } from "./ownTable";
import { RoomPainter } from "./roomPainter";

export type RoomPhase = "outside" | "walking_in" | "inside";

/** What React needs to know; it changes a few times a song, not every frame. */
export interface RoomView {
  phase: RoomPhase;
  segment: CueSegment | null;
  performance: Performance | null;
  stagingMode: StagingMode | undefined;
  /** Where the player is, relative to the canvas. */
  screen: Rectangle | null;
  isWaitingForGuest: boolean;
  isFollowingShow: boolean;
  isMuted: boolean;
  isPhoneLit: boolean;
  isSwaying: boolean;
}

const WALK_SECONDS = 3.2;
const ARRIVAL_VEIL_SECONDS = 1.6;
const BLACKOUT_VEIL = 0.55;
const BLACKOUT_SECONDS = 2.5;
const VEIL_FADE_PER_SECOND = 0.6;
/** A tab that was hidden must not make the room jump. */
const LONGEST_FRAME_SECONDS = 0.1;
/** One clap is felt for about this long. */
const OWN_CLAP_FADE_PER_SECOND = 0.35;
const OWN_CLAP = 0.22;

const CROWD: Record<CueSegment["kind"], { level: number; seconds: number }> = {
  closed: { level: 0.15, seconds: 2 },
  waiting: { level: 0.5, seconds: 2.5 },
  blackout: { level: 0, seconds: 2.4 },
  walk_on: { level: 0, seconds: 1 },
  song: { level: 0, seconds: 1.5 },
  interlude: { level: 0.12, seconds: 3 },
  finale: { level: 0.3, seconds: 4 },
  finished: { level: 0.55, seconds: 4 },
  cancelled: { level: 0.2, seconds: 3 },
};
/** The room thanks the singer at the start of these. */
const APPLAUDED: Partial<Record<CueSegment["kind"], { loudness: number; seconds: number }>> = {
  walk_on: { loudness: 0.75, seconds: 5 },
  interlude: { loudness: 1, seconds: 6 },
  finale: { loudness: 1, seconds: 6.5 },
};
/** Applause for something that happened longer ago would only confuse. */
const APPLAUSE_WITHIN_MILLISECONDS = 2_500;
const REPORT_LOOK_EVERY = 250;
const HOUSE_LIGHT_FALLBACK = "#ffb56b";

/**
 * Runs the room sixty times a second. It follows the cue of the backend and
 * decides nothing about the show; React only hears about it when it changes.
 */
export class Room {
  readonly view = new Store<RoomView>({
    phase: "outside",
    segment: null,
    performance: null,
    stagingMode: undefined,
    screen: null,
    isWaitingForGuest: false,
    isFollowingShow: true,
    isMuted: false,
    isPhoneLit: false,
    isSwaying: false,
  });

  private readonly painter: RoomPainter;
  private readonly ownTable = createOwnTable();
  private readonly startedAt = performance.now();
  private readonly stopListening: () => void;
  private desk: SoundDesk | null = null;
  private performer: Performer | null = null;
  private mood: Mood | null = null;
  private walkStartedAt = 0;
  private walkSeconds = WALK_SECONDS;
  private veil = 0;
  private ownClapping = 0;
  private pulse: RoomPulse = { gestures: {} };
  private previousFrameAt = performance.now();
  private frameRequest = 0;
  private reportTimer: ReturnType<typeof setInterval> | undefined;

  constructor(
    canvas: HTMLCanvasElement,
    private readonly screen: HTMLElement,
    private readonly visit: Visit,
  ) {
    this.painter = new RoomPainter(canvas);
    this.stopListening = visit.listen({
      onSeek: ({ atServerTimeMilliseconds, positionMilliseconds, segmentId }) =>
        this.performer?.seek(segmentId, positionMilliseconds, atServerTimeMilliseconds),
      onPulse: (pulse) => this.feel(pulse),
      onTableGesture: () => this.desk?.clink(),
    });
    this.frameRequest = requestAnimationFrame(() => this.frame());
  }

  /** Returns the measures that the page around the canvas has to keep to. */
  resize(width: number, height: number): Layout {
    this.painter.resize(width, height);
    this.arrangeStage();
    return this.painter.layout;
  }

  /** Must run inside a click: browsers allow sound only then. */
  wakeSound(): void {
    this.desk ??= new SoundDesk();
    void this.desk.wake();
  }

  walkIn(isStraight: boolean): void {
    if (this.view.read().phase !== "outside") return;
    this.desk ??= new SoundDesk();
    this.performer = new Performer(
      { desk: this.desk, screen: this.screen, serverNow: () => this.visit.clock.serverNow() },
      (report) => this.visit.report(report),
      (state) => this.handlePerformer(state),
    );
    const { cue, content } = this.visit.store.read();
    const scene = cue && content?.scenes[cue.sceneryKey];
    if (scene) {
      this.desk.setAmbience(scene.ambienceKey);
      this.desk.enterRoom(isOutdoor(cue.sceneryKey));
    }
    this.walkSeconds = isStraight ? 0.01 : WALK_SECONDS;
    this.walkStartedAt = performance.now();
    this.view.change({ phase: "walking_in" });
    this.startReporting();
  }

  gesture(key: GestureKey): void {
    const { isPhoneLit, isSwaying } = this.view.read();
    if (key === "phone_light") {
      this.ownTable.isPhoneLit = !isPhoneLit;
      this.view.change({ isPhoneLit: !isPhoneLit });
      this.visit.gesture(key, !isPhoneLit);
      return;
    }
    if (key === "sway") {
      this.view.change({ isSwaying: !isSwaying });
      this.visit.gesture(key, !isSwaying);
      return;
    }
    this.visit.gesture(key);
    // The guest sees their own gesture at once; the room hears it a moment later.
    if (key === "clap") {
      this.ownClapping = Math.min(1, this.ownClapping + OWN_CLAP);
      this.desk?.applaud(0.3, 2.2);
    } else if (key === "cheer") {
      this.desk?.applaud(0.5, 3);
    } else if (key === "toss_flower") {
      this.painter.flowers.toss(1, this.seconds());
    } else {
      this.desk?.clink();
      sip(this.ownTable, this.seconds());
    }
  }

  sip(): void {
    if (sip(this.ownTable, this.seconds())) setTimeout(() => this.desk?.clink(), 2_300);
  }

  toggleMute(): void {
    const isMuted = !this.view.read().isMuted;
    this.desk?.setMuted(isMuted);
    this.performer?.setMuted(isMuted);
    this.view.change({ isMuted });
  }

  returnToShow(): void {
    this.performer?.returnToShow();
  }

  dispose(): void {
    cancelAnimationFrame(this.frameRequest);
    clearInterval(this.reportTimer);
    this.stopListening();
    this.performer?.stop();
    this.desk?.dispose();
  }

  private seconds(): number {
    return toSeconds(this.visit.clock.serverNow());
  }

  private frame(): void {
    const now = performance.now();
    const deltaSeconds = clamp((now - this.previousFrameAt) / 1000, 0, LONGEST_FRAME_SECONDS);
    this.previousFrameAt = now;
    this.follow();
    this.draw(now, deltaSeconds);
    this.frameRequest = requestAnimationFrame(() => this.frame());
  }

  /** Brings the room in line with the cue that is held. */
  private follow(): void {
    const { cue, content } = this.visit.store.read();
    if (!cue || !content) return;
    const scene = content.scenes[cue.sceneryKey];
    if (scene && this.painter.moveTo({ sceneryKey: cue.sceneryKey, scene }) && this.view.read().phase === "inside") {
      this.veil = 1;
      this.desk?.setAmbience(scene.ambienceKey);
      this.desk?.enterRoom(isOutdoor(cue.sceneryKey));
    }
    const segment = segmentAt(cue, this.visit.clock.serverNow());
    const view = this.view.read();
    const performance = segment.performanceId ? (content.performances[segment.performanceId] ?? null) : null;
    const isSameSegment = view.segment?.segmentId === segment.segmentId && view.segment.kind === segment.kind;
    // The content of a song that was just chosen may arrive after its cue.
    const isContentLate = performance !== null && view.performance === null;
    if (isSameSegment && !isContentLate) return;
    this.view.change({ segment, performance, stagingMode: segment.stagingMode, isPhoneLit: false, isSwaying: false });
    this.ownTable.isPhoneLit = false;
    if (view.phase === "inside") this.beginSegment(segment, performance);
  }

  private beginSegment(segment: CueSegment, performance: Performance | null): void {
    const crowd = CROWD[segment.kind];
    this.desk?.setCrowd(crowd.level, crowd.seconds);
    const applause = APPLAUDED[segment.kind];
    const isJustNow = this.visit.clock.serverNow() - segment.startsAtMilliseconds < APPLAUSE_WITHIN_MILLISECONDS;
    if (applause && isJustNow) this.desk?.applaud(applause.loudness, applause.seconds);
    this.performer?.perform(segment, performance);
    this.arrangeStage();
  }

  private handlePerformer({ isFollowingShow, isWaitingForGuest, stagingMode }: PerformerState): void {
    this.view.change({ isFollowingShow, isWaitingForGuest, stagingMode });
    this.arrangeStage();
  }

  /** Moves the player to where the scenery left room for it. */
  private arrangeStage(): void {
    const { phase, segment, stagingMode } = this.view.read();
    const { screen } = this.places();
    const isShown = phase === "inside" && segment?.kind === "song" && screen && stagingMode !== "blended_video";
    this.screen.hidden = !isShown;
    if (screen) {
      Object.assign(this.screen.style, {
        left: `${screen.x}px`,
        top: `${screen.y}px`,
        width: `${screen.width}px`,
        height: `${screen.height}px`,
      });
    }
    this.view.change({ screen: isShown ? screen : null });
  }

  private places(): StagePlaces {
    return arrange(this.painter.layout, findStaging(this.view.read().stagingMode).arrangement);
  }

  private draw(now: number, deltaSeconds: number): void {
    const { performance: song, phase, segment, stagingMode } = this.view.read();
    if (phase !== "inside") {
      const progress = phase === "outside" ? 0 : (now - this.walkStartedAt) / 1000 / this.walkSeconds;
      const seconds = (now - this.startedAt) / 1000;
      const veil = phase === "outside" ? 1 - clamp(seconds / ARRIVAL_VEIL_SECONDS, 0, 1) : clamp(progress * 2 - 1, 0, 1);
      this.painter.drawEntrance(seconds, clamp(progress, 0, 1), veil);
      if (progress >= 1 && segment) {
        this.veil = 1;
        this.view.change({ phase: "inside" });
        this.beginSegment(segment, song);
      }
      return;
    }
    const { cue, content } = this.visit.store.read();
    if (!segment || !cue || !content) return;

    this.ownClapping = Math.max(0, this.ownClapping - OWN_CLAP_FADE_PER_SECOND * deltaSeconds);
    const { gestures } = this.pulse;
    const input: MoodInput = {
      segment,
      performance: song,
      hasSinger: findStaging(stagingMode).hasSinger,
      houseLight: findScenery(cue.sceneryKey).houseLight,
      accent: parseColor(content.scenes[cue.sceneryKey]?.accentColor ?? HOUSE_LIGHT_FALLBACK),
      serverNow: this.visit.clock.serverNow(),
      deltaSeconds,
      energy: this.energy(),
      clapping: Math.max(this.ownClapping, gestures.clap?.rate ?? 0, gestures.cheer?.rate ?? 0),
      phones: gestures.phone_light?.share ?? 0,
      swaying: gestures.sway?.share ?? 0,
    };
    this.mood ??= createMood(input);
    advanceMood(this.mood, input);

    const sinceStart = (input.serverNow - segment.startsAtMilliseconds) / 1000;
    const blackout = segment.kind === "blackout" ? BLACKOUT_VEIL * clamp(sinceStart / BLACKOUT_SECONDS, 0, 1) : 0;
    this.veil = Math.max(blackout, this.veil - VEIL_FADE_PER_SECOND * deltaSeconds);
    this.painter.drawRoom({
      mood: this.mood,
      places: this.places(),
      seconds: toSeconds(input.serverNow),
      ownTable: this.ownTable,
      veil: this.veil,
      isScreenVisible: segment.kind === "song",
      blendedVideo: this.performer?.blendedVideo ?? null,
    });
  }

  /** YouTube's sound cannot be measured, so beside a screen the singer hums along. */
  private energy(): number {
    if (!this.performer || !this.mood) return 0;
    const isBesideScreen = this.view.read().stagingMode === "singer_beside_screen";
    return isBesideScreen ? 0.3 * Math.abs(Math.sin(this.mood.beat * Math.PI * 0.5)) : this.performer.energy;
  }

  private feel(pulse: RoomPulse): void {
    this.pulse = pulse;
    if (this.view.read().phase !== "inside") return;
    const { cheer, clap, raise_glass: raise, toss_flower: flowers } = pulse.gestures;
    const loudness = Math.max(clap?.rate ?? 0, cheer?.rate ?? 0);
    if (loudness > 0) this.desk?.applaud(loudness, 2.6);
    if (flowers?.burst) this.painter.flowers.toss(flowers.burst, this.seconds());
    if (raise?.burst) this.desk?.clink();
  }

  /** Looks often, so that a new interval from the backend counts at once. */
  private startReporting(): void {
    let reportedAt = performance.now();
    this.reportTimer = setInterval(() => {
      const { reportIntervalMilliseconds } = this.visit.store.read();
      if (performance.now() - reportedAt < reportIntervalMilliseconds) return;
      reportedAt = performance.now();
      this.performer?.report();
    }, REPORT_LOOK_EVERY);
  }
}

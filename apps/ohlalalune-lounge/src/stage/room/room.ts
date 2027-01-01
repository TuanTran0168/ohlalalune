import { type CueSegment, GESTURES, type Performance, type RoomPulse, type Scene } from "@ohlalalune/contracts";

import { segmentAt } from "@/live/cue";
import type { Evening, GestureKey } from "@/live/evening";
import { Store } from "@/live/store";
import type { GuestSound } from "@/playback/guestSounds";
import { NowPlaying } from "@/playback/nowPlaying";
import { Performer, type PerformerState } from "@/playback/performer";
import { volumeBeforeSleep } from "@/playback/sleepTimer";
import { FULL_VOLUMES, SoundDesk, type Volumes } from "@/playback/soundDesk";
import { clamp } from "@/stage/drawing/numbers";
import { lineUpOf } from "@/stage/sceneries";
import { isOutdoor, type SceneryKey } from "@/stage/sceneries/names";
import { DOOR_SOUNDS } from "./doorSounds";
import type { ThemeKey } from "@/stage/themes/names";

import { FramePace } from "./framePace";
import type { HouseLook } from "./houseLook";
import { hasRoomForWords, type Layout, type Rectangle } from "./layout";
import { isMove } from "./moves";
import { type OthersPart, Pace, withoutOwnPart } from "./otherGuests";
import { REFILL_AFTER_SECONDS, SIP_SECONDS } from "./ownTable";
import { RoomCamera } from "./roomCamera";
import { findStaging, hangsInFrame, type StagingMode } from "./staging";
import { type WayOut, wayOut } from "./walk";

type RoomPhase = "outside" | "walking_in" | "inside" | "walking_out";

/** How a guest comes in: with the whole scene at the door, from another room, or without any of it. */
export type Arrival = "street" | "next_door" | "straight";

/** What React needs to know; it changes a few times a song, not every frame. */
export interface RoomView {
  phase: RoomPhase;
  segment: CueSegment | null;
  performance: Performance | null;
  stagingMode: StagingMode | undefined;
  /** The song after this pause. Missing while a song is sung, and where guests may still choose it. */
  comingUp: Performance | null;
  /** What this part of the day is called, in a room whose music follows the hour. */
  theme: string | undefined;
  /** What the room is drawn with, once that is known. */
  themeKey: ThemeKey | undefined;
  /** That of the lamps in this place, as `#rrggbb`. */
  accentColor: string | undefined;
  /** The singer and the band take the stage, and a video only its corner, until this guest turns to the video. */
  isSingerFirst: boolean;
  /** This guest wants to press the buttons of the player, and sees them whenever the mouse is on it. */
  isVideoPressable: boolean;
  /** Videos show their captions, where they have any. */
  hasCaptions: boolean;
  /** Where the player is, relative to the canvas. */
  screen: Rectangle | null;
  /** On a very low window the player ends where the actions begin. */
  hasRoomForWords: boolean;
  isWaitingForGuest: boolean;
  isFollowingShow: boolean;
  isMuted: boolean;
  volumes: Volumes;
  /** When the music goes out for a guest who wants to sleep, by the clock of this device. */
  sleepsAtMilliseconds: number | null;
  /** The music went out by itself, and stays out until the guest wants it back. */
  isAsleep: boolean;
  isPhoneLit: boolean;
  isSwaying: boolean;
  isAskingForEncore: boolean;
}

const WALK_SECONDS: Record<Arrival, number> = { street: 3.2, next_door: 1.9, straight: 0.01 };
const LEAVE_SECONDS = 2.1;
/** Without the walk there is only the dark between two rooms. */
const LEAVE_SECONDS_WITHOUT_MOTION = 0.4;
/** The guest stands up first. */
const STEPS_AFTER_SECONDS = 1;
const DOOR_OPENS_AFTER_SECONDS = 0.35;
/** A tab that was hidden must not make the room jump. */
const LONGEST_FRAME_SECONDS = 0.1;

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
/** These stay on until the guest presses again; the view tells which are. */
const HELD_GESTURES: Partial<Record<GestureKey, "isPhoneLit" | "isSwaying" | "isAskingForEncore">> = {
  phone_light: "isPhoneLit",
  sway: "isSwaying",
  encore: "isAskingForEncore",
};
const heldGestures = Object.entries(HELD_GESTURES) as [GestureKey, NonNullable<(typeof HELD_GESTURES)[GestureKey]>][];
/** What this guest hears of their own gestures. How it looks is in `moves.ts`, and the sounds are in `guestSounds.ts`. */
const OWN_GESTURES: Partial<Record<GestureKey, { sound?: GuestSound; isDrink?: boolean }>> = {
  clap: { sound: "clap" },
  cheer: { sound: "cheer" },
  raise_glass: { sound: "clink", isDrink: true },
  clink_glass: { sound: "clink", isDrink: true },
};
/** The glass has to reach the mouth first. */
const SWALLOWS_AFTER_SECONDS = 0.8;
/** A hidden tab draws nothing, but its show has to go on. */
const LOOK_EVERY = 250;

/** What a guest holds up stays up for as long as Realtime allows it. */
const isAvailable = (key: GestureKey, { kind }: CueSegment): boolean =>
  GESTURES.some((gesture) => gesture.key === key && gesture.availableIn.includes(kind));

/**
 * Runs the room. It follows the cue of the backend and decides nothing about the
 * show; React only hears about it when it changes. The camera draws it sixty
 * times a second for as long as somebody can see it.
 */
export class Room {
  readonly view = new Store<RoomView>({
    phase: "outside",
    segment: null,
    performance: null,
    comingUp: null,
    stagingMode: undefined,
    theme: undefined,
    themeKey: undefined,
    accentColor: undefined,
    isSingerFirst: true,
    isVideoPressable: false,
    hasCaptions: false,
    screen: null,
    hasRoomForWords: true,
    isWaitingForGuest: false,
    isFollowingShow: true,
    isMuted: false,
    volumes: FULL_VOLUMES,
    sleepsAtMilliseconds: null,
    isAsleep: false,
    isPhoneLit: false,
    isSwaying: false,
    isAskingForEncore: false,
  });

  private readonly camera: RoomCamera;
  private readonly lookTimer: ReturnType<typeof setInterval>;
  private readonly stopListening: () => void;
  private readonly nowPlaying = new NowPlaying((isSilent) => this.answerMediaKeys(isSilent));
  private desk: SoundDesk | null = null;
  private performer: Performer | null = null;
  private walkStartedAt = 0;
  private walkSeconds = WALK_SECONDS.street;
  private arrival: Arrival = "street";
  private pulse: RoomPulse = { gestures: {} };
  private readonly ownPaces: Partial<Record<GestureKey, Pace>> = { clap: new Pace(), cheer: new Pace() };
  private readonly framePace = new FramePace();
  private previousFrameAt = performance.now();
  private frameRequest = 0;
  private reportedAt = 0;
  private isDisposed = false;

  constructor(
    canvas: HTMLCanvasElement,
    private readonly screen: HTMLElement,
    private readonly evening: Evening,
    private readonly houseLook: HouseLook,
  ) {
    this.camera = new RoomCamera(canvas);
    this.stopListening = evening.listen({
      onWelcome: () => this.repeatToggles(),
      onSeek: ({ atServerTimeMilliseconds, positionMilliseconds, segmentId }) =>
        this.performer?.seek(segmentId, positionMilliseconds, atServerTimeMilliseconds),
      onPulse: (pulse, sentAt) => this.feel(pulse, sentAt),
      onTableGesture: ({ guestId, key }) => {
        this.desk?.play("clink");
        this.camera.moveMate(guestId, key, this.evening.serverNow());
      },
    });
    this.frameRequest = requestAnimationFrame(() => this.frame());
    this.lookTimer = setInterval(() => this.look(), LOOK_EVERY);
  }

  /** Returns the measures that the page around the canvas has to keep to. */
  resize(width: number, height: number, mayHaveTwoRows = false): Layout {
    this.camera.resize(width, height, mayHaveTwoRows);
    this.arrangeStage();
    return this.camera.layout;
  }

  /** Must run inside a click: browsers allow sound only then. */
  wakeSound(): void {
    void this.openDesk().wake();
  }

  walkIn(arrival: Arrival): void {
    // The guest may have left the page while the ticket was being torn.
    if (this.isDisposed || this.view.read().phase !== "outside") return;
    const desk = this.openDesk();
    this.performer = new Performer(
      { desk, screen: this.screen, serverNow: () => this.evening.serverNow() },
      (report) => this.evening.report(report),
      (state) => this.handlePerformer(state),
    );
    this.performer.setCaptions(this.view.read().hasCaptions);
    const { cue, content } = this.evening.store.read();
    const scene = cue && content?.scenes[cue.sceneryKey];
    if (scene) {
      desk.setAmbience(scene.ambienceKey);
      desk.enterRoom(isOutdoor(cue.sceneryKey));
    }
    this.applyVolumes();
    this.arrival = arrival;
    this.walkSeconds = WALK_SECONDS[arrival];
    if (arrival !== "straight") {
      desk.play("steps");
      if (cue) desk.play(DOOR_SOUNDS[cue.sceneryKey], DOOR_OPENS_AFTER_SECONDS);
    }
    this.walkStartedAt = performance.now();
    this.view.change({ phase: "walking_in" });
  }

  /** Resolves when the guest is out of the door. What comes next is up to the page. */
  async walkOut(): Promise<void> {
    if (this.view.read().phase !== "inside") return;
    this.walkSeconds = this.camera.prefersStillness ? LEAVE_SECONDS_WITHOUT_MOTION : LEAVE_SECONDS;
    this.walkStartedAt = performance.now();
    this.desk?.leaveRoom(this.walkSeconds);
    if (!this.camera.prefersStillness) this.desk?.play("steps", STEPS_AFTER_SECONDS);
    this.view.change({ phase: "walking_out" });
    await new Promise((resolve) => setTimeout(resolve, this.walkSeconds * 1_000));
  }

  gesture(key: GestureKey): void {
    const lit = HELD_GESTURES[key];
    if (lit) {
      const isActive = !this.view.read()[lit];
      this.camera.hold(key, isActive);
      this.view.change({ [lit]: isActive });
      this.evening.gesture(key, isActive);
      return;
    }
    this.evening.gesture(key);
    // The guest sees and hears their own gesture at once; the room a moment later.
    const { isDrink, sound } = OWN_GESTURES[key] ?? {};
    if (sound) this.desk?.play(sound);
    if (isDrink) this.sip();
    else if (isMove(key)) this.camera.move(key, this.evening.serverNow());
    this.ownPaces[key]?.add(performance.now());
  }

  /** After a lost connection the light of this guest would be missing in the room. */
  private repeatToggles(): void {
    this.follow();
    const view = this.view.read();
    for (const [key, lit] of heldGestures) if (view[lit]) this.evening.gesture(key, true);
  }

  sip(): void {
    const drunk = this.camera.sip(this.evening.serverNow());
    if (drunk === "nothing") return;
    this.camera.move("raise_glass", this.evening.serverNow());
    this.desk?.play("drink", SWALLOWS_AFTER_SECONDS);
    if (drunk === "last_sip") this.desk?.play("pour", SIP_SECONDS + REFILL_AFTER_SECONDS);
  }

  toggleMute(): void {
    this.view.change({ isMuted: !this.view.read().isMuted, isAsleep: false });
    this.applyVolumes();
  }

  /** The room goes on; only this guest hears it fade out. */
  sleepAt(sleepsAtMilliseconds: number | null): void {
    this.view.change({ sleepsAtMilliseconds });
    this.applyVolumes();
  }

  setVolumes(volumes: Volumes): void {
    this.view.change({ volumes });
    this.applyVolumes();
  }

  /** Only this guest looks at the stage differently; the show stays as it was planned. */
  setSingerFirst(isSingerFirst: boolean): void {
    this.view.change({ isSingerFirst });
    this.arrangeStage();
  }

  setVideoPressable(isVideoPressable: boolean): void {
    this.view.change({ isVideoPressable });
    this.letMousePass();
  }

  setCaptions(hasCaptions: boolean): void {
    this.view.change({ hasCaptions });
    this.performer?.setCaptions(hasCaptions);
  }

  returnToShow(): void {
    this.performer?.returnToShow();
  }

  dispose(): void {
    this.isDisposed = true;
    cancelAnimationFrame(this.frameRequest);
    clearInterval(this.lookTimer);
    this.stopListening();
    this.camera.dispose();
    this.performer?.stop();
    this.nowPlaying.dispose();
    this.desk?.dispose();
    this.desk = null;
  }

  private openDesk(): SoundDesk {
    if (!this.desk) {
      this.desk = new SoundDesk();
      this.applyVolumes();
    }
    return this.desk;
  }

  private applyVolumes(): void {
    const { isMuted, phase, sleepsAtMilliseconds, volumes: chosen } = this.view.read();
    const stays = phase === "walking_out" ? 1 - clamp(this.walked(performance.now()), 0, 1) : 1;
    const left = volumeBeforeSleep(sleepsAtMilliseconds, Date.now()) * stays;
    const volumes = { music: chosen.music * left, room: chosen.room * left };
    this.desk?.setMuted(isMuted);
    this.desk?.setVolumes(volumes);
    this.performer?.setVolume(isMuted ? 0 : volumes.music);
    this.nowPlaying.setSilent(isMuted);
  }

  private answerMediaKeys(isSilent: boolean): void {
    const { isFollowingShow, isMuted } = this.view.read();
    if (isMuted !== isSilent) this.toggleMute();
    if (!isSilent && !isFollowingShow) this.returnToShow();
  }

  private frame(): void {
    this.frameRequest = requestAnimationFrame(() => this.frame());
    const now = performance.now();
    if (!this.framePace.isDue(now, this.performer?.isStarved ?? false)) return;
    const deltaSeconds = clamp((now - this.previousFrameAt) / 1000, 0, LONGEST_FRAME_SECONDS);
    this.previousFrameAt = now;
    this.follow();
    this.draw(now, deltaSeconds);
  }

  /** What has to happen whether or not anybody is looking. */
  private look(): void {
    this.follow();
    this.fallAsleep();
    if (this.view.read().phase === "walking_out") this.applyVolumes();
    this.letMousePass();
    const { reportIntervalMilliseconds } = this.evening.store.read();
    const now = performance.now();
    if (!this.performer || now - this.reportedAt < reportIntervalMilliseconds) return;
    this.reportedAt = now;
    this.performer.report();
  }

  /** Nothing may lie over the player, so the player itself lets the mouse through. */
  private letMousePass(): void {
    const isPassing = !this.view.read().isVideoPressable && (this.performer?.canMissMouse ?? false);
    this.screen.toggleAttribute("data-mouse-passes", isPassing);
  }

  private fallAsleep(): void {
    const { sleepsAtMilliseconds } = this.view.read();
    if (sleepsAtMilliseconds === null) return;
    const left = volumeBeforeSleep(sleepsAtMilliseconds, Date.now());
    if (left === 1) return;
    if (left === 0) this.view.change({ isMuted: true, isAsleep: true, sleepsAtMilliseconds: null });
    this.applyVolumes();
  }

  /** The theme changes with the next song, so that it never changes in the middle of one. */
  private dress(sceneryKey: SceneryKey, scene: Scene, { startsAtMilliseconds }: CueSegment): void {
    const themeKey = this.houseLook.themeAt(startsAtMilliseconds);
    if (!themeKey) return;
    const { accentColor } = scene;
    const shown = this.view.read();
    if (shown.themeKey !== themeKey || shown.accentColor !== accentColor) this.view.change({ themeKey, accentColor });
    const seasonKey = this.houseLook.seasonAt(this.evening.serverNow());
    const isElsewhere = this.camera.moveTo({ sceneryKey, scene, seasonKey, themeKey });
    if (!isElsewhere || this.view.read().phase !== "inside") return;
    this.camera.close();
    this.desk?.setAmbience(scene.ambienceKey);
    this.desk?.enterRoom(isOutdoor(sceneryKey));
  }

  /** Brings the room in line with the cue that is held. */
  private follow(): void {
    const { cue, content } = this.evening.store.read();
    if (!cue || !content) return;
    const scene = content.scenes[cue.sceneryKey];
    const segment = segmentAt(cue, this.evening.serverNow());
    if (scene) this.dress(cue.sceneryKey, scene, segment);
    if (this.view.read().theme !== cue.theme) this.view.change({ theme: cue.theme });
    const view = this.view.read();
    const performance = segment.performanceId ? (content.performances[segment.performanceId] ?? null) : null;
    const isSameSegment = view.segment?.segmentId === segment.segmentId && view.segment.kind === segment.kind;
    // The content of a song that was just chosen may arrive after its cue.
    const isContentLate = performance !== null && view.performance === null;
    const isNew = !isSameSegment || isContentLate;
    if (isNew) {
      const held = Object.fromEntries(heldGestures.map(([key, lit]) => [lit, view[lit] && isAvailable(key, segment)]));
      // An evening may still choose its next song, a music room has chosen long ago.
      const nextId = content.mode === "loop" && performance === null ? cue.next?.performanceId : undefined;
      const comingUp = (nextId && content.performances[nextId]) || null;
      this.view.change({ segment, performance, comingUp, stagingMode: segment.stagingMode, ...held });
      for (const [key, lit] of heldGestures) this.camera.hold(key, held[lit] ?? false);
    }
    if (view.phase === "walking_in" && this.walked(globalThis.performance.now()) >= 1) {
      if (this.arrival === "straight") this.camera.close();
      else this.camera.arrive();
      this.view.change({ phase: "inside" });
      this.beginSegment(segment, performance);
    } else if (view.phase === "inside" && isNew) {
      this.beginSegment(segment, performance);
    }
  }

  private walked(now: number): number {
    return (now - this.walkStartedAt) / 1000 / this.walkSeconds;
  }

  private beginSegment(segment: CueSegment, performance: Performance | null): void {
    this.framePace.startAgain();
    const crowd = CROWD[segment.kind];
    this.desk?.setCrowd(crowd.level, crowd.seconds);
    const applause = APPLAUDED[segment.kind];
    const isJustNow = this.evening.serverNow() - segment.startsAtMilliseconds < APPLAUSE_WITHIN_MILLISECONDS;
    if (applause && isJustNow) this.desk?.applaud(applause.loudness, applause.seconds);
    const { content, cue } = this.evening.store.read();
    if (cue) this.performer?.perform(segment, performance, lineUpOf(cue.sceneryKey, content?.scenes[cue.sceneryKey]));
    // YouTube's player tells the lock screen itself what it plays.
    const isOurs = performance !== null && performance.source.kind !== "youtube";
    const album = content?.title ?? "";
    this.nowPlaying.show(isOurs ? { title: performance.title, artist: performance.artist, album } : null);
    this.arrangeStage();
  }

  private handlePerformer({ isFollowingShow, isWaitingForGuest, stagingMode }: PerformerState): void {
    this.view.change({ isFollowingShow, isWaitingForGuest, stagingMode });
    this.arrangeStage();
  }

  /** Moves the player to where the scenery left room for it. */
  private arrangeStage(): void {
    const { isSingerFirst, phase, segment, stagingMode } = this.view.read();
    const { screen } = this.camera.places(stagingMode, isSingerFirst);
    const isInRoom = phase === "inside" || phase === "walking_out";
    const isShown = isInRoom && segment?.kind === "song" && screen && stagingMode !== "blended_video";
    this.screen.hidden = !isShown;
    if (screen) {
      Object.assign(this.screen.style, {
        left: `${screen.x}px`,
        top: `${screen.y}px`,
        width: `${screen.width}px`,
        height: `${screen.height}px`,
      });
    }
    const shown = isShown ? screen : null;
    this.view.change({ screen: shown, hasRoomForWords: hasRoomForWords(this.camera.layout, shown) });
  }

  private draw(now: number, deltaSeconds: number): void {
    const { isSingerFirst, performance: song, phase, segment, stagingMode } = this.view.read();
    if (phase === "outside" || phase === "walking_in") {
      this.camera.drawEntrance(now, phase === "outside" ? null : this.walked(now), this.arrival === "next_door");
      return;
    }
    const { cue, content, guestId, table } = this.evening.store.read();
    if (!segment || !cue || !content) return;
    this.camera.sit(table, guestId, this.evening.serverNow());
    const screen = this.camera.drawRoom({
      cue,
      content,
      segment,
      performance: song,
      stagingMode,
      isSingerFirst,
      serverNow: this.evening.serverNow(),
      deltaSeconds,
      others: this.others(),
      energy: hangsInFrame(findStaging(stagingMode)) ? null : (this.performer?.energy ?? 0),
      blendedVideo: this.performer?.blendedVideo ?? null,
      wayOut: phase === "walking_out" ? this.wayOut(now) : null,
    });
    this.carryPlayer(screen);
  }

  private wayOut(now: number): WayOut {
    const walked = clamp(this.walked(now), 0, 1);
    const { layout, prefersStillness } = this.camera;
    return prefersStillness ? { ...wayOut(0, layout), veil: walked } : wayOut(walked, layout);
  }

  /** The player has its final size all the time: another one in every frame would cost it its picture. */
  private carryPlayer(seen: Rectangle | null): void {
    const { screen: place } = this.view.read();
    if (!place) return;
    if (!seen) {
      this.screen.hidden = true;
      return;
    }
    const isThere = Math.abs(seen.x - place.x) + Math.abs(seen.y - place.y) + Math.abs(seen.width - place.width) < 1;
    const scale = `${seen.width / place.width}, ${seen.height / place.height}`;
    const transform = isThere ? "" : `translate(${seen.x - place.x}px, ${seen.y - place.y}px) scale(${scale})`;
    if (this.screen.style.transform !== transform) this.screen.style.transform = transform;
  }

  private others(): OthersPart {
    const now = performance.now();
    const { isPhoneLit, isSwaying } = this.view.read();
    return withoutOwnPart(this.pulse, {
      claps: this.ownPaces.clap?.at(now) ?? 0,
      cheers: this.ownPaces.cheer?.at(now) ?? 0,
      isPhoneLit,
      isSwaying,
    });
  }

  private feel(pulse: RoomPulse, sentAt: number): void {
    this.pulse = pulse;
    if (this.view.read().phase !== "inside") return;
    const { raise_glass: raise, toss_flower: flowers } = pulse.gestures;
    const { cheering, clapping } = this.others();
    const loudness = Math.max(clapping, cheering);
    if (loudness > 0) this.desk?.applaud(loudness, 2.6);
    if (flowers?.burst) this.camera.receiveFlowers(flowers.burst, sentAt);
    if (raise?.burst) this.desk?.play("clink");
  }
}

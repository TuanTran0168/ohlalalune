import type { CueSegment, Performance, StageContent, StageCue } from "@ohlalalune/contracts";

import { segmentAt } from "@/live/cue";
import { Store } from "@/live/store";
import type { SeasonKey } from "@/stage/seasons";

import { NOBODY_MOVES } from "./otherGuests";
import { RoomCamera } from "./roomCamera";
import { findStaging, type StagingMode } from "./staging";

/** What can be seen from the street. */
export interface OpenStageSource {
  read(): { cue: StageCue; content: StageContent } | null;
  serverNow(): number;
}

export interface WindowView {
  segment: CueSegment | null;
  performance: Performance | null;
}

/** It decorates a page that is read and scrolled, so half the frames are enough. */
const FRAME_MILLISECONDS = 1000 / 30;
const LONGEST_FRAME_SECONDS = 0.1;

/** A player belongs inside the room; seen from the street somebody always sings. */
const withoutScreen = (mode: StagingMode | undefined): StagingMode | undefined =>
  findStaging(mode).arrangement === "singer_only" ? mode : "singer_solo";

/** Looks into a room from outside: the show as it is now, without sound. */
export class RoomWindow {
  readonly view = new Store<WindowView>({ segment: null, performance: null });

  private readonly camera: RoomCamera;
  private readonly resizes: ResizeObserver;
  private readonly sight: IntersectionObserver;
  private isInSight = false;
  private frameRequest = 0;
  private previousFrameAt = 0;

  constructor(
    canvas: HTMLCanvasElement,
    private readonly stage: OpenStageSource,
    private readonly seasonAt: (atMilliseconds: number) => SeasonKey | null,
  ) {
    this.camera = new RoomCamera(canvas);
    this.resizes = new ResizeObserver(() => {
      this.camera.resize(canvas.clientWidth, canvas.clientHeight);
      this.draw(0);
    });
    this.resizes.observe(canvas);
    this.sight = new IntersectionObserver((entries) => {
      this.isInSight = entries.at(-1)?.isIntersecting ?? false;
    });
    this.sight.observe(canvas);
    this.frameRequest = requestAnimationFrame((now) => this.frame(now));
  }

  dispose(): void {
    cancelAnimationFrame(this.frameRequest);
    this.resizes.disconnect();
    this.sight.disconnect();
    this.camera.dispose();
  }

  private frame(now: number): void {
    this.frameRequest = requestAnimationFrame((next) => this.frame(next));
    const elapsed = now - this.previousFrameAt;
    if (!this.isInSight || elapsed < FRAME_MILLISECONDS) return;
    this.previousFrameAt = now;
    this.draw(Math.min(elapsed / 1000, LONGEST_FRAME_SECONDS));
  }

  private draw(deltaSeconds: number): void {
    const seen = this.stage.read();
    const scene = seen?.content.scenes[seen.cue.sceneryKey];
    if (!seen || !scene) return;
    const { content, cue } = seen;
    const serverNow = this.stage.serverNow();
    if (this.camera.moveTo({ sceneryKey: cue.sceneryKey, scene, seasonKey: this.seasonAt(serverNow) })) this.camera.close();
    const segment = segmentAt(cue, serverNow);
    const performance = content.performances[segment.performanceId ?? ""] ?? null;
    const held = this.view.read();
    if (held.segment !== segment || held.performance !== performance) this.view.change({ segment, performance });
    this.camera.drawRoom({
      cue,
      content,
      segment,
      performance,
      stagingMode: withoutScreen(segment.stagingMode),
      serverNow,
      deltaSeconds,
      others: NOBODY_MOVES,
      energy: null,
      blendedVideo: null,
    });
  }
}

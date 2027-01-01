import type { CueSegment, Performance, StageContent, StageCue } from "@ohlalalune/contracts";

import { segmentAt } from "@/live/cue";
import { Store } from "@/live/store";

import { FramePace } from "./framePace";
import type { HouseLook } from "./houseLook";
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
  private readonly framePace = new FramePace();
  private previousFrameAt = 0;

  constructor(
    canvas: HTMLCanvasElement,
    private readonly stage: OpenStageSource,
    private readonly look: HouseLook,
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
    if (!this.isInSight || !this.framePace.isDue(now, false)) return;
    this.previousFrameAt = now;
    this.draw(Math.min(elapsed / 1000, LONGEST_FRAME_SECONDS));
  }

  private draw(deltaSeconds: number): void {
    const seen = this.stage.read();
    const scene = seen?.content.scenes[seen.cue.sceneryKey];
    const serverNow = this.stage.serverNow();
    const themeKey = this.look.themeAt(serverNow);
    if (!seen || !scene || !themeKey) return;
    const { content, cue } = seen;
    const { sceneryKey } = cue;
    if (this.camera.moveTo({ sceneryKey, scene, seasonKey: this.look.seasonAt(serverNow), themeKey })) this.camera.close();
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

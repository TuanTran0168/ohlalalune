import type { CueSegment, Performance } from "@ohlalalune/contracts";

import type { PlaybackReport } from "@/live/evening";
import type { LineUpKey } from "@/stage/performers/band/lineUps";
import type { SingerKey } from "@/stage/performers/singerKey";
import { singerOf } from "@/stage/performers/singerKey";
import type { StagingMode } from "@/stage/room/staging";

import { ARRANGEMENTS, type ArrangementKey } from "./arrangements";
import { EmbeddedSource } from "./embeddedSource";
import { HouseBand } from "./houseBand";
import { MediaFile } from "./mediaFile";
import type { PlaybackListener, PlaybackSource } from "./playbackSource";
import type { SoundDesk } from "./soundDesk";

type SourceKind = Performance["source"]["kind"];
type SourceOf<Kind extends SourceKind> = Extract<Performance["source"], { kind: Kind }>;

interface Stage {
  desk: SoundDesk;
  /** Where the players of other places live: above the canvas, with nothing over it. */
  screen: HTMLElement;
  serverNow(): number;
}

interface Song {
  segment: CueSegment;
  performance: Performance;
  /** Who is on stage while it is played. */
  lineUp: LineUpKey;
  listener: PlaybackListener;
}

type Factory<Kind extends SourceKind> = (source: SourceOf<Kind>, song: Song, stage: Stage) => PlaybackSource;

const FACTORIES: { [Kind in SourceKind]: Factory<Kind> } = {
  youtube: (source, { listener }, { screen }) =>
    new EmbeddedSource(screen, "youtube", source.videoId, source.startMilliseconds, listener),
  embedded: (source, { listener }, { screen }) => new EmbeddedSource(screen, source.provider, source.trackId, 0, listener),
  licensed_audio: (source, { listener }, { desk }) =>
    new MediaFile(new Audio(), source.url, source.voiceTrackUrl, desk, listener),
  licensed_video: (source, { listener, segment }, { desk, screen }) => {
    const video = document.createElement("video");
    video.playsInline = true;
    // A blended recording is drawn into the room, so its element stays unseen.
    if (segment.stagingMode !== "blended_video") screen.replaceChildren(video);
    return new MediaFile(video, source.url, undefined, desk, listener);
  },
  synthesized: (source, song, { desk }) => playHouseBand(source.arrangementKey, song, desk, singerOf(song.segment)),
};

function playHouseBand(
  key: ArrangementKey,
  { lineUp, performance, segment }: Song,
  desk: SoundDesk,
  singer: SingerKey | null,
): HouseBand {
  const end = segment.endsAtMilliseconds ?? segment.startsAtMilliseconds;
  return new HouseBand(desk, {
    // A page that has been open for a day may not know the newest tune.
    arrangement: ARRANGEMENTS[key] ?? ARRANGEMENTS[FALLBACK_ARRANGEMENT],
    beatsPerMinute: performance.beatsPerMinute,
    durationMilliseconds: end - segment.startsAtMilliseconds,
    singer,
    lineUp,
  });
}

/** What the band plays while a recording cannot be shown. */
const FALLBACK_ARRANGEMENT: ArrangementKey = "late_ballad";

export interface PerformerState {
  /** The staging mode in use, which differs from the cue after a failure. */
  stagingMode: StagingMode | undefined;
  isWaitingForGuest: boolean;
  isFollowingShow: boolean;
}

/** Plays whatever is on stage, and tells the backend how it goes. */
export class Performer {
  private song: Song | null = null;
  private source: PlaybackSource | null = null;
  private stagingMode: StagingMode | undefined;
  private volume = 1;
  private hasCaptions = false;

  constructor(
    private readonly stage: Stage,
    private readonly send: (report: PlaybackReport) => void,
    private readonly onChange: (state: PerformerState) => void,
  ) {}

  get energy(): number {
    return this.source?.energy ?? 0;
  }

  get isStarved(): boolean {
    return this.source?.isStarved ?? false;
  }

  get canMissMouse(): boolean {
    return this.source?.canMissMouse ?? false;
  }

  /** The recording to blend into the room, if there is one. */
  get blendedVideo(): HTMLVideoElement | null {
    const { source, stagingMode } = this;
    if (stagingMode !== "blended_video" || !(source instanceof MediaFile)) return null;
    return source.element instanceof HTMLVideoElement ? source.element : null;
  }

  perform(segment: CueSegment, performance: Performance | null, lineUp: LineUpKey): void {
    if (this.song?.segment.segmentId === segment.segmentId) return;
    this.stop();
    this.stagingMode = segment.stagingMode;
    if (segment.kind === "song" && performance) {
      const listener: PlaybackListener = {
        onStateChange: () => {
          this.report();
          this.announce();
        },
        onFailure: (code) => this.fallBack(code),
      };
      this.song = { segment, performance, lineUp, listener };
      this.start(this.create(this.song));
    }
    this.announce();
  }

  seek(segmentId: string, position: number, atServerTime: number): void {
    if (this.song?.segment.segmentId !== segmentId) return;
    this.source?.playFrom(position + this.stage.serverNow() - atServerTime);
  }

  /** The guest wandered off in the song and wants to hear what the room hears. */
  returnToShow(): void {
    if (!this.source || !this.song) return;
    this.source.playFrom(this.stage.serverNow() - this.song.segment.startsAtMilliseconds);
    this.announce();
  }

  report(errorCode?: string): void {
    if (!this.source || !this.song) return;
    this.send({
      segmentId: this.song.segment.segmentId,
      positionMilliseconds: Math.max(0, Math.round(this.source.position)),
      measuredAtMilliseconds: Math.round(this.stage.serverNow()),
      playerState: errorCode ? "failed" : this.source.state,
      isFollowingShow: this.source.isFollowingShow,
      ...(errorCode && { errorCode }),
    });
  }

  setVolume(volume: number): void {
    this.volume = volume;
    this.source?.setVolume(volume);
  }

  setCaptions(isOn: boolean): void {
    this.hasCaptions = isOn;
    this.source?.setCaptions?.(isOn);
  }

  stop(): void {
    this.source?.dispose();
    this.source = null;
    this.song = null;
    this.stage.screen.replaceChildren();
  }

  private create(song: Song): PlaybackSource {
    const { source } = song.performance;
    const factory = FACTORIES[source.kind] as Factory<SourceKind>;
    return factory(source, song, this.stage);
  }

  private start(source: PlaybackSource): void {
    this.source = source;
    source.setVolume(this.volume);
    source.setCaptions?.(this.hasCaptions);
    if (this.song) source.playFrom(this.stage.serverNow() - this.song.segment.startsAtMilliseconds);
  }

  /** The show must go on: the band plays until the next song. */
  private fallBack(errorCode: string): void {
    if (!this.song) return;
    this.report(errorCode);
    this.source?.dispose();
    this.stage.screen.replaceChildren();
    this.stagingMode = this.song.performance.fallbackStagingMode;
    this.start(playHouseBand(FALLBACK_ARRANGEMENT, this.song, this.stage.desk, null));
    this.announce();
  }

  private announce(): void {
    this.onChange({
      stagingMode: this.stagingMode,
      isWaitingForGuest: this.source?.isWaitingForGuest ?? false,
      isFollowingShow: this.source?.isFollowingShow ?? true,
    });
  }
}

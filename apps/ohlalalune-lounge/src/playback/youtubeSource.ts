import type { PlaybackListener, PlaybackSource, PlayerState } from "./playbackSource";
import { loadYouTubeApi, type YouTubePlayer, YouTubeState } from "./youtubeApi";

const STATES: Record<number, PlayerState> = {
  [YouTubeState.unstarted]: "buffering",
  [YouTubeState.ended]: "paused",
  [YouTubeState.playing]: "playing",
  [YouTubeState.paused]: "paused",
  [YouTubeState.buffering]: "buffering",
  [YouTubeState.cued]: "paused",
};

/** https://developers.google.com/youtube/iframe_api_reference#onError */
const ERROR_CODES: Record<number, string> = {
  2: "invalid_video",
  5: "player_error",
  100: "video_removed",
  101: "embed_disabled",
  150: "embed_disabled",
  153: "missing_referrer",
};

const LOUDEST = 100;
const WATCH_MILLISECONDS = 500;
/** Our own seeks need a moment to show up in the position. */
const SETTLE_MILLISECONDS = 3_000;
/** A position that moves this much more than time itself was moved by the guest. */
const GUEST_JUMP_MILLISECONDS = 3_000;
/** How often to ask whether a video that does not play yet is loading or waits for the guest. */
const CHECK_START_MILLISECONDS = 6_000;

/** Whether the guest used the player's own bar to go somewhere else. */
export const isGuestJump = (moved: number, elapsed: number) =>
  moved - elapsed > GUEST_JUMP_MILLISECONDS || moved < -GUEST_JUMP_MILLISECONDS;

/**
 * YouTube's own player, untouched. Pausing and seeking stay the guest's right:
 * the lounge notices, stops following the show and offers a way back.
 */
export class YouTubeSource implements PlaybackSource {
  state: PlayerState = "buffering";
  isFollowingShow = true;
  isWaitingForGuest = false;
  readonly energy = 0;

  private player: YouTubePlayer | null = null;
  private isReady = false;
  private isDisposed = false;
  private wanted: { position: number; at: number } = { position: 0, at: performance.now() };
  private seen = { position: 0, at: 0 };
  private seekedAt = Number.NEGATIVE_INFINITY;
  private volume = 1;
  private readonly watch = setInterval(() => this.look(), WATCH_MILLISECONDS);
  private isLoading = false;
  private readonly startCheck = setInterval(() => this.checkStart(), CHECK_START_MILLISECONDS);

  constructor(
    private readonly holder: HTMLElement,
    private readonly videoId: string,
    private readonly startMilliseconds: number,
    private readonly listener: PlaybackListener,
  ) {}

  get position(): number {
    if (!this.player || !this.isReady) return 0;
    return this.player.getCurrentTime() * 1000 - this.startMilliseconds;
  }

  playFrom(position: number): void {
    this.wanted = { position, at: performance.now() };
    this.isFollowingShow = true;
    if (!this.player) {
      void this.open();
      return;
    }
    if (!this.isReady) return;
    this.seekToWanted();
    this.player.playVideo();
  }

  setVolume(volume: number): void {
    this.volume = volume;
    if (!this.player || !this.isReady) return;
    if (volume === 0) {
      this.player.mute();
      return;
    }
    this.player.unMute();
    this.player.setVolume(Math.round(volume * LOUDEST));
  }

  dispose(): void {
    this.isDisposed = true;
    clearInterval(this.watch);
    clearInterval(this.startCheck);
    this.player?.destroy();
    this.player = null;
    this.holder.replaceChildren();
  }

  private async open(): Promise<void> {
    const api = await loadYouTubeApi().catch(() => null);
    if (this.isDisposed || this.player) return;
    if (!api) {
      this.fail("player_unavailable");
      return;
    }
    // The API replaces this element with its frame.
    const target = document.createElement("div");
    this.holder.replaceChildren(target);
    const opened = this.wanted;
    this.player = new api.Player(target, {
      videoId: this.videoId,
      width: "100%",
      height: "100%",
      playerVars: {
        autoplay: 1,
        // The room decides what is played and how loud. A press on the picture still pauses it.
        controls: 0,
        playsinline: 1,
        rel: 0,
        start: Math.max(0, Math.floor((this.wantedNow() + this.startMilliseconds) / 1000)),
        origin: location.origin,
      },
      events: {
        onReady: () => {
          if (this.isDisposed) return;
          this.isReady = true;
          this.setVolume(this.volume);
          // The guest may have gone elsewhere while the player was loading.
          if (this.wanted !== opened) this.seekToWanted();
          this.player?.playVideo();
        },
        onStateChange: ({ data }) => this.handleState(data),
        onError: ({ data }) => this.fail(ERROR_CODES[data] ?? "player_error"),
        onAutoplayBlocked: () => this.waitForGuest(),
      },
    });
  }

  private wantedNow(): number {
    return this.wanted.position + (performance.now() - this.wanted.at);
  }

  private seekToWanted(): void {
    this.seekedAt = performance.now();
    this.player?.seekTo((this.wantedNow() + this.startMilliseconds) / 1000, true);
  }

  private handleState(data: number): void {
    if (this.isDisposed) return;
    const state = STATES[data] ?? "buffering";
    this.isLoading = data === YouTubeState.buffering;
    if (data === YouTubeState.playing) {
      clearInterval(this.startCheck);
      if (this.isWaitingForGuest) {
        // The song went on while the guest was looking for the play button.
        this.isWaitingForGuest = false;
        this.seekToWanted();
      }
    }
    if (data === YouTubeState.paused && !this.isWaitingForGuest) this.isFollowingShow = false;
    if (state === this.state) return;
    this.state = state;
    this.listener.onStateChange();
  }

  private look(): void {
    if (!this.isReady || this.state !== "playing") return;
    const now = performance.now();
    const { position } = this;
    const isSettled = now - this.seekedAt > SETTLE_MILLISECONDS;
    if (isSettled && this.seen.at && this.isFollowingShow && isGuestJump(position - this.seen.position, now - this.seen.at)) {
      this.isFollowingShow = false;
      this.listener.onStateChange();
    }
    this.seen = { position, at: now };
  }

  /** Some browsers block a video without saying so. One that is loading was let through. */
  private checkStart(): void {
    if (this.isLoading) return;
    clearInterval(this.startCheck);
    this.waitForGuest();
  }

  private waitForGuest(): void {
    if (this.isDisposed || this.state === "playing" || this.state === "failed") return;
    this.isWaitingForGuest = true;
    this.listener.onStateChange();
  }

  private fail(code: string): void {
    if (this.isDisposed || this.state === "failed") return;
    this.state = "failed";
    this.isWaitingForGuest = false;
    this.listener.onFailure(code);
  }
}

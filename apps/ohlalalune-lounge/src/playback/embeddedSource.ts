import type { PlaybackListener, PlaybackSource, PlayerState } from "./playbackSource";
import { openTrackPlayer } from "./providers";
import type { TrackPlayer, TrackState } from "./providers/trackPlayer";

/** In the words of the backend. */
const STATES: Record<TrackState, PlayerState> = {
  waiting: "buffering",
  loading: "buffering",
  playing: "playing",
  paused: "paused",
  ended: "paused",
};

const WATCH_MILLISECONDS = 500;
/** Our own seeks need a moment to show up in the position. */
const SETTLE_MILLISECONDS = 3_000;
/** A position that moves this much more than time itself was moved by the guest. */
const GUEST_JUMP_MILLISECONDS = 3_000;
/** How often to ask whether a track that does not play yet is loading or waits for the guest. */
const CHECK_START_MILLISECONDS = 6_000;

/** A picture that stands still this long may be an advertisement, with a button to skip it. */
const STANDS_AFTER_MILLISECONDS = 1_500;

/** Whether the guest used the player's own bar to go somewhere else. */
export const isGuestJump = (moved: number, elapsed: number) =>
  moved - elapsed > GUEST_JUMP_MILLISECONDS || moved < -GUEST_JUMP_MILLISECONDS;

/**
 * The player of another place, untouched. Pausing and seeking stay the guest's
 * right: the lounge notices, stops following the show and offers a way back.
 */
export class EmbeddedSource implements PlaybackSource {
  state: PlayerState = "buffering";
  isFollowingShow = true;
  isWaitingForGuest = false;
  readonly energy = 0;
  /** These players do not tell waiting for the network from waiting for the computer. */
  readonly isStarved = false;

  private player: TrackPlayer | null = null;
  private isOpening = false;
  private isDisposed = false;
  private wanted: { position: number; at: number } = { position: 0, at: performance.now() };
  private seen = { position: 0, at: 0 };
  private seekedAt = Number.NEGATIVE_INFINITY;
  private movedAt = Number.NEGATIVE_INFINITY;
  private volume = 1;
  private hasCaptions = false;
  private readonly watch = setInterval(() => this.look(), WATCH_MILLISECONDS);
  private isLoading = false;
  private readonly startCheck = setInterval(() => this.checkStart(), CHECK_START_MILLISECONDS);

  constructor(
    private readonly holder: HTMLElement,
    private readonly provider: string,
    private readonly trackId: string,
    private readonly startMilliseconds: number,
    private readonly listener: PlaybackListener,
  ) {}

  get position(): number {
    return this.player ? this.player.position - this.startMilliseconds : 0;
  }

  /** Whoever paused, has to press play, or may skip something needs the buttons of the player. */
  get canMissMouse(): boolean {
    const isRunning = this.state === "playing" && performance.now() - this.movedAt < STANDS_AFTER_MILLISECONDS;
    return isRunning && this.isFollowingShow;
  }

  playFrom(position: number): void {
    this.wanted = { position, at: performance.now() };
    this.isFollowingShow = true;
    if (!this.player) {
      void this.open();
      return;
    }
    this.seekToWanted();
    this.player.play();
  }

  setVolume(volume: number): void {
    this.volume = volume;
    this.player?.setVolume(volume);
  }

  setCaptions(isOn: boolean): void {
    this.hasCaptions = isOn;
    this.player?.setCaptions?.(isOn);
  }

  dispose(): void {
    this.isDisposed = true;
    clearInterval(this.watch);
    clearInterval(this.startCheck);
    this.player?.dispose();
    this.player = null;
    this.holder.replaceChildren();
  }

  private async open(): Promise<void> {
    if (this.isOpening) return;
    this.isOpening = true;
    const opened = this.wanted;
    const player = await openTrackPlayer(this.provider, {
      holder: this.holder,
      trackId: this.trackId,
      startsAt: Math.max(0, this.wantedNow() + this.startMilliseconds),
      isPreview: false,
      events: {
        onState: (state) => this.handleState(state),
        onBlocked: () => this.waitForGuest(),
        onFailure: (code) => this.fail(code),
      },
    }).catch(() => null);
    if (!player) {
      this.fail("player_unavailable");
      return;
    }
    if (this.isDisposed) {
      player.dispose();
      return;
    }
    this.player = player;
    player.setVolume(this.volume);
    player.setCaptions?.(this.hasCaptions);
    // The guest may have gone elsewhere while the player was loading.
    if (this.wanted !== opened) this.seekToWanted();
    player.play();
  }

  private wantedNow(): number {
    return this.wanted.position + (performance.now() - this.wanted.at);
  }

  private seekToWanted(): void {
    this.seekedAt = performance.now();
    this.player?.seekTo(this.wantedNow() + this.startMilliseconds);
  }

  private handleState(told: TrackState): void {
    if (this.isDisposed) return;
    const state = STATES[told];
    this.isLoading = told === "loading";
    if (told === "playing") {
      clearInterval(this.startCheck);
      if (this.isWaitingForGuest) {
        // The song went on while the guest was looking for the play button.
        this.isWaitingForGuest = false;
        this.seekToWanted();
      }
    }
    if (told === "paused" && !this.isWaitingForGuest) this.isFollowingShow = false;
    if (state === this.state) return;
    this.state = state;
    this.listener.onStateChange();
  }

  private look(): void {
    if (this.state !== "playing") return;
    const now = performance.now();
    const { position } = this;
    const isSettled = now - this.seekedAt > SETTLE_MILLISECONDS;
    if (isSettled && this.seen.at && this.isFollowingShow && isGuestJump(position - this.seen.position, now - this.seen.at)) {
      this.isFollowingShow = false;
      this.listener.onStateChange();
    }
    if (position !== this.seen.position) this.movedAt = now;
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

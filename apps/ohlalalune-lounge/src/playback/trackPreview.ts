import { openTrackPlayer } from "./providers";
import type { TrackPlayer } from "./providers/trackPlayer";

const SECOND = 1_000;

export interface TrackFacts {
  /** Empty when the player does not say. */
  title: string;
  artist: string;
  /** Rounded down, so that the song ends with the track and not after it. */
  durationMilliseconds: number;
}

interface PreviewListener {
  onFacts(facts: TrackFacts): void;
  /** It was removed, or its owner does not let other pages play it. */
  onRefused(): void;
}

/** A player with one track that waits, and what the player knows about it. */
export class TrackPreview {
  private player: TrackPlayer | null = null;
  private isDisposed = false;

  constructor(
    private readonly holder: HTMLElement,
    provider: string,
    trackId: string,
    private readonly listener: PreviewListener,
  ) {
    void this.open(provider, trackId);
  }

  dispose(): void {
    this.isDisposed = true;
    this.player?.dispose();
    this.holder.replaceChildren();
  }

  private async open(provider: string, trackId: string): Promise<void> {
    const refuse = () => !this.isDisposed && this.listener.onRefused();
    // Some tracks tell their length only once they play.
    const events = { onState: () => this.look(), onBlocked: () => {}, onFailure: refuse };
    const player = await openTrackPlayer(provider, { holder: this.holder, trackId, startsAt: 0, isPreview: true, events }).catch(
      () => null,
    );
    if (this.isDisposed) player?.dispose();
    else if (!player) refuse();
    else {
      this.player = player;
      this.look();
    }
  }

  private look(): void {
    if (this.isDisposed || !this.player?.duration) return;
    const { duration, names = { title: "", artist: "" } } = this.player;
    this.listener.onFacts({ ...names, durationMilliseconds: Math.floor(duration / SECOND) * SECOND });
  }
}

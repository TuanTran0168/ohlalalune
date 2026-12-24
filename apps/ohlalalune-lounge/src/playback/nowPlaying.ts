export interface SongTitle {
  title: string;
  artist: string;
  /** The name of the evening. */
  album: string;
}

/**
 * The lock screen, headphones and media keys. A show cannot be paused, so their
 * pause button makes the room silent and their play button brings the sound back
 * at the moment that everybody hears.
 */
export class NowPlaying {
  private readonly session = "mediaSession" in navigator ? navigator.mediaSession : null;

  constructor(onSilence: (isSilent: boolean) => void) {
    this.session?.setActionHandler("pause", () => onSilence(true));
    this.session?.setActionHandler("play", () => onSilence(false));
  }

  show(song: SongTitle | null): void {
    if (this.session) this.session.metadata = song && new MediaMetadata(song);
  }

  setSilent(isSilent: boolean): void {
    if (this.session) this.session.playbackState = isSilent ? "paused" : "none";
  }

  dispose(): void {
    this.show(null);
    this.setSilent(false);
    this.session?.setActionHandler("pause", null);
    this.session?.setActionHandler("play", null);
  }
}

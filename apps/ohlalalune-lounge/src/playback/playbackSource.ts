export type PlayerState = "playing" | "buffering" | "paused" | "failed";

export interface PlaybackListener {
  onStateChange(): void;
  /** The song cannot be played here; `code` goes to the backend. */
  onFailure(code: string): void;
}

/** Anything that can play a song: a player on a page, a file, a house band. */
export interface PlaybackSource {
  readonly state: PlayerState;
  /** Milliseconds from the start of the song. */
  readonly position: number;
  /** False after the guest paused or moved the song by themselves. */
  readonly isFollowingShow: boolean;
  /** The browser refused to start by itself: the guest has to press play. */
  readonly isWaitingForGuest: boolean;
  /** It has all it needs and still stands still: this computer has too much to do. */
  readonly isStarved: boolean;
  /** It plays by itself, and a mouse would only bring up buttons over the picture. */
  readonly canMissMouse: boolean;
  /** How loudly somebody sings, from 0 to 1. */
  readonly energy: number;
  playFrom(position: number): void;
  /** From 0, which is silent, to 1. */
  setVolume(volume: number): void;
  /** Only the players of other places have captions. */
  setCaptions?(isOn: boolean): void;
  dispose(): void;
}

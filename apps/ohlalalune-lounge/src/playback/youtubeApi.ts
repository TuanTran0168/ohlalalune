/** The part of the YouTube IFrame API that the lounge uses. */
export interface YouTubePlayer {
  playVideo(): void;
  seekTo(seconds: number, allowSeekAhead: boolean): void;
  getCurrentTime(): number;
  /** 0 until the player knows. */
  getDuration(): number;
  /** Not in the reference, so it may be gone one day. */
  getVideoData?(): { title?: string; author?: string };
  mute(): void;
  unMute(): void;
  /** From 0 to 100. Phones by Apple ignore it. */
  setVolume(volume: number): void;
  destroy(): void;
}

export const YouTubeState = { unstarted: -1, ended: 0, playing: 1, paused: 2, buffering: 3, cued: 5 } as const;

interface PlayerOptions {
  videoId: string;
  width: string;
  height: string;
  playerVars: Record<string, string | number>;
  events: {
    onReady(): void;
    onStateChange(event: { data: number }): void;
    onError(event: { data: number }): void;
    onAutoplayBlocked(): void;
  };
}

interface YouTubeApi {
  Player: new (element: HTMLElement, options: PlayerOptions) => YouTubePlayer;
}

declare global {
  interface Window {
    YT?: Partial<YouTubeApi>;
    onYouTubeIframeAPIReady?: () => void;
  }
}

const SCRIPT_URL = "https://www.youtube.com/iframe_api";
const LOAD_WITHIN_MILLISECONDS = 10_000;

let loading: Promise<YouTubeApi> | null = null;

/** Loads the script once. A failed attempt may be repeated. */
export function loadYouTubeApi(): Promise<YouTubeApi> {
  loading ??= new Promise<YouTubeApi>((resolve, reject) => {
    if (window.YT?.Player) {
      resolve(window.YT as YouTubeApi);
      return;
    }
    window.onYouTubeIframeAPIReady = () => resolve(window.YT as YouTubeApi);
    const script = document.createElement("script");
    script.src = SCRIPT_URL;
    script.onerror = () => reject(new Error("the YouTube player did not load"));
    document.head.append(script);
    setTimeout(() => reject(new Error("the YouTube player took too long")), LOAD_WITHIN_MILLISECONDS);
  }).catch((error: unknown) => {
    loading = null;
    throw error;
  });
  return loading;
}

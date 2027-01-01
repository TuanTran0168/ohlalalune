import { chooseCaptions, type OpenTrackPlayer, providerScript, type TrackState } from "./trackPlayer";

/** The part of the YouTube IFrame API that the lounge uses. */
interface YouTubePlayer {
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
  /** The modules that are loaded. Captions load a moment after the video starts. */
  getOptions(): string[];
  getOption(module: string, option: string): unknown;
  setOption(module: string, option: string, value: unknown): void;
  destroy(): void;
}

interface CaptionTrack {
  languageCode: string;
}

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
    onApiChange(): void;
  };
}

interface YouTubeApi {
  Player: new (element: HTMLElement, options: PlayerOptions) => YouTubePlayer;
}

declare global {
  interface Window {
    YT?: YouTubeApi;
    onYouTubeIframeAPIReady?: () => void;
  }
}

/** https://developers.google.com/youtube/iframe_api_reference#onStateChange */
const STATES: Record<number, TrackState> = { [-1]: "waiting", 0: "ended", 1: "playing", 2: "paused", 3: "loading", 5: "waiting" };

/** https://developers.google.com/youtube/iframe_api_reference#onError */
const ERROR_CODES: Record<number, string> = {
  2: "invalid_video",
  5: "player_error",
  100: "video_removed",
  101: "embed_disabled",
  150: "embed_disabled",
  153: "missing_referrer",
};

/** The module with the captions, and the track it shows: an empty one shows nothing. */
const CAPTIONS = "captions";
const NO_TRACK = {};

const LOUDEST = 100;
const SECOND = 1_000;

const loadApi = providerScript<YouTubeApi>("https://www.youtube.com/iframe_api", (found) => {
  // This script only fetches the real one, which may have been faster than this line.
  if (window.YT?.Player) found(window.YT);
  else window.onYouTubeIframeAPIReady = () => window.YT && found(window.YT);
});

export const openYouTube: OpenTrackPlayer = async ({ events, holder, isPreview, startsAt, trackId }) => {
  const api = await loadApi();
  // The API replaces this element with its frame.
  const target = document.createElement("div");
  holder.replaceChildren(target);
  let hasCaptions = false;
  const applyCaptions = (to: YouTubePlayer) => {
    // A preview has the button of the player for it.
    if (isPreview || !to.getOptions().includes(CAPTIONS)) return;
    const known = to.getOption(CAPTIONS, "tracklist");
    const tracks = (Array.isArray(known) ? (known as CaptionTrack[]) : []).map((track) => ({
      track,
      language: track.languageCode,
    }));
    to.setOption(CAPTIONS, "track", (hasCaptions && chooseCaptions(tracks)?.track) || NO_TRACK);
  };
  const player = await new Promise<YouTubePlayer>((resolve) => {
    const opened: YouTubePlayer = new api.Player(target, {
      videoId: trackId,
      width: "100%",
      height: "100%",
      playerVars: {
        autoplay: isPreview ? 0 : 1,
        // The room decides what is played and how loud. A press on the picture still pauses it.
        controls: isPreview ? 1 : 0,
        playsinline: 1,
        rel: 0,
        start: Math.floor(startsAt / SECOND),
        origin: location.origin,
      },
      events: {
        onReady: () => resolve(opened),
        onStateChange: ({ data }) => events.onState(STATES[data] ?? "loading"),
        onError: ({ data }) => events.onFailure(ERROR_CODES[data] ?? "player_error"),
        onAutoplayBlocked: () => events.onBlocked(),
        onApiChange: () => applyCaptions(opened),
      },
    });
  });
  return {
    get position() {
      return player.getCurrentTime() * SECOND;
    },
    get duration() {
      return player.getDuration() * SECOND;
    },
    get names() {
      const { author = "", title = "" } = player.getVideoData?.() ?? {};
      return { title, artist: author };
    },
    play: () => player.playVideo(),
    seekTo: (position) => player.seekTo(position / SECOND, true),
    setVolume: (volume) => {
      if (volume === 0) {
        player.mute();
        return;
      }
      player.unMute();
      player.setVolume(Math.round(volume * LOUDEST));
    },
    setCaptions: (isOn) => {
      hasCaptions = isOn;
      applyCaptions(player);
    },
    dispose: () => player.destroy(),
  };
};

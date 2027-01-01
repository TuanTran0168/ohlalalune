import { chooseCaptions, type OpenTrackPlayer, playerFrame, Playhead, providerScript } from "./trackPlayer";

/** https://github.com/vimeo/player.js */
interface VimeoPlayer {
  ready(): Promise<void>;
  on(event: string, listener: (told: { seconds?: number; name?: string }) => void): void;
  play(): Promise<void>;
  setCurrentTime(seconds: number): Promise<unknown>;
  /** From 0 to 1. */
  setVolume(volume: number): Promise<unknown>;
  getDuration(): Promise<number>;
  getTextTracks(): Promise<{ language: string }[]>;
  enableTextTrack(language: string): Promise<unknown>;
  disableTextTrack(): Promise<unknown>;
  destroy(): Promise<void>;
}

interface VimeoApi {
  Player: new (frame: HTMLIFrameElement) => VimeoPlayer;
}

declare global {
  interface Window {
    Vimeo?: VimeoApi;
  }
}

const SECOND = 1_000;
/** The player says "paused" right before it says that the video is over. */
const END_MILLISECONDS = 1_000;
const BLOCKED = "NotAllowedError";
const ERROR_CODES: Record<string, string> = {
  NotFoundError: "video_removed",
  PrivacyError: "embed_disabled",
  PasswordError: "embed_disabled",
};

const loadApi = providerScript<VimeoApi>(
  "https://player.vimeo.com/api/player.js",
  (found) => window.Vimeo && found(window.Vimeo),
);

const nameOf = (error: unknown) => (error instanceof Error ? error.name : "");

export const openVimeo: OpenTrackPlayer = async ({ events, holder, startsAt, trackId }) => {
  const api = await loadApi();
  const look = new URLSearchParams({ dnt: "1", playsinline: "1", autopause: "0", title: "0", byline: "0", portrait: "0" });
  const player = new api.Player(playerFrame(holder, `https://player.vimeo.com/video/${trackId}?${look}`, "Vimeo"));
  const playhead = new Playhead();
  try {
    await player.ready();
  } catch (error) {
    events.onFailure(ERROR_CODES[nameOf(error)] ?? "player_error");
    throw error;
  }
  const duration = (await player.getDuration()) * SECOND;
  const hear = ({ seconds }: { seconds?: number }, isMoving: boolean) =>
    playhead.move(seconds === undefined ? playhead.position : seconds * SECOND, isMoving);
  player.on("playing", (told) => {
    hear(told, true);
    events.onState("playing");
  });
  player.on("timeupdate", (told) => hear(told, true));
  player.on("seeked", (told) => hear(told, false));
  player.on("bufferstart", () => events.onState("loading"));
  player.on("bufferend", () => events.onState("playing"));
  player.on("pause", (told) => {
    hear(told, false);
    events.onState(playhead.position >= duration - END_MILLISECONDS ? "ended" : "paused");
  });
  player.on("ended", () => events.onState("ended"));
  // What is asked for one after the other may be answered late, or never when the guest left.
  const ask = (answer: Promise<unknown>) => void answer.catch(() => {});
  const seekTo = (position: number) => {
    playhead.move(position);
    ask(player.setCurrentTime(position / SECOND));
  };
  const showCaptions = async () => {
    const chosen = chooseCaptions(await player.getTextTracks());
    if (chosen) await player.enableTextTrack(chosen.language);
  };
  if (startsAt > 0) seekTo(startsAt);
  return {
    get position() {
      return playhead.position;
    },
    get duration() {
      return duration;
    },
    play: () => void player.play().catch((error: unknown) => nameOf(error) === BLOCKED && events.onBlocked()),
    seekTo,
    setVolume: (volume) => ask(player.setVolume(volume)),
    setCaptions: (isOn) => ask(isOn ? showCaptions() : player.disableTextTrack()),
    dispose: () => {
      ask(player.destroy());
      holder.replaceChildren();
    },
  };
};

import { type OpenTrackPlayer, playerFrame, Playhead, providerScript, type TrackState } from "./trackPlayer";

/** https://developers.soundcloud.com/docs/api/html5-widget */
interface SoundCloudWidget {
  bind(event: string, listener: (told?: { currentPosition?: number }) => void): void;
  play(): void;
  seekTo(milliseconds: number): void;
  /** From 0 to 100. */
  setVolume(volume: number): void;
  getDuration(answer: (milliseconds: number) => void): void;
}

interface SoundCloudApi {
  Widget: (frame: HTMLIFrameElement) => SoundCloudWidget;
}

declare global {
  interface Window {
    SC?: SoundCloudApi;
  }
}

const TRACK_ADDRESS = "https://api.soundcloud.com/tracks/";
const LOUDEST = 100;
/** The widget says "paused" right before it says that the track is over. */
const END_MILLISECONDS = 1_500;

const loadApi = providerScript<SoundCloudApi>("https://w.soundcloud.com/player/api.js", (found) => window.SC && found(window.SC));

export const openSoundCloud: OpenTrackPlayer = async ({ events, holder, startsAt, trackId }) => {
  const api = await loadApi();
  const look = new URLSearchParams({
    url: TRACK_ADDRESS + trackId,
    visual: "true",
    auto_play: "false",
    hide_related: "true",
    show_comments: "false",
    show_reposts: "false",
  });
  const widget = api.Widget(playerFrame(holder, `https://w.soundcloud.com/player/?${look}`, "SoundCloud"));
  const playhead = new Playhead();
  let duration = 0;
  // The widget forgets where to go when it has not played yet.
  let wanted: { position: number; at: number } | null = startsAt > 0 ? { position: startsAt, at: performance.now() } : null;
  let hasPlayed = false;
  const tell = (state: TrackState) => {
    playhead.move(playhead.position, state === "playing");
    events.onState(state);
  };
  const position = () => (wanted ? wanted.position + performance.now() - wanted.at : playhead.position);
  const goToWanted = () => {
    hasPlayed = true;
    if (!wanted) return;
    const target = position();
    wanted = null;
    playhead.move(target);
    widget.seekTo(target);
  };
  widget.bind("error", () => events.onFailure("player_error"));
  widget.bind("play", () => tell("playing"));
  widget.bind("pause", () => tell(position() >= duration - END_MILLISECONDS ? "ended" : "paused"));
  widget.bind("finish", () => tell("ended"));
  widget.bind("playProgress", (told) => {
    playhead.move(told?.currentPosition ?? playhead.position, true);
    goToWanted();
  });
  await new Promise<void>((resolve) => widget.bind("ready", () => resolve()));
  duration = await new Promise<number>((resolve) => widget.getDuration(resolve));
  return {
    get position() {
      return position();
    },
    get duration() {
      return duration;
    },
    play: () => widget.play(),
    seekTo: (target) => {
      wanted = { position: target, at: performance.now() };
      if (hasPlayed) goToWanted();
    },
    setVolume: (volume) => widget.setVolume(Math.round(volume * LOUDEST)),
    dispose: () => holder.replaceChildren(),
  };
};

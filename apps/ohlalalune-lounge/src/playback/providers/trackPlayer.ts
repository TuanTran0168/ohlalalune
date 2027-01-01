/** What a player does. "waiting" is a track that neither plays nor loads. */
export type TrackState = "waiting" | "loading" | "playing" | "paused" | "ended";

export interface TrackPlayerEvents {
  onState(state: TrackState): void;
  /** The browser refused to start by itself. Not every player can tell. */
  onBlocked(): void;
  /** The track cannot be played here; `code` goes to the backend. */
  onFailure(code: string): void;
}

/**
 * The player of one place with music, in a frame of its own. A new place is one
 * more implementation: the room only knows these few words. All times are in
 * milliseconds from the start of the track.
 */
export interface TrackPlayer {
  readonly position: number;
  /** 0 until the player knows. */
  readonly duration: number;
  /** What the player calls the track, for a page that did not ask the backend. */
  readonly names?: { title: string; artist: string };
  play(): void;
  seekTo(position: number): void;
  /** From 0, which is silent, to 1. */
  setVolume(volume: number): void;
  /** Missing where a track never has captions. Words that are part of the picture always stay. */
  setCaptions?(isOn: boolean): void;
  dispose(): void;
}

export interface TrackRequest {
  holder: HTMLElement;
  trackId: string;
  startsAt: number;
  /** A preview waits for the guest, and shows all buttons. */
  isPreview: boolean;
  events: TrackPlayerEvents;
}

/** Resolves when the player listens, and rejects when it is out of reach. */
export type OpenTrackPlayer = (request: TrackRequest) => Promise<TrackPlayer>;

interface CaptionTrack {
  language: string;
}

const HOUSE_LANGUAGE = "vi";

/** The words in the language of the house, or else the first there are. */
export const chooseCaptions = <Track extends CaptionTrack>(tracks: readonly Track[]): Track | undefined =>
  tracks.find(({ language }) => language.split("-")[0] === HOUSE_LANGUAGE) ?? tracks[0];

const LOAD_WITHIN_MILLISECONDS = 10_000;

/** Loads the script of a provider once. A failed attempt may be repeated. */
export function providerScript<Api>(url: string, whenLoaded: (found: (api: Api) => void) => void): () => Promise<Api> {
  let loading: Promise<Api> | null = null;
  return () => {
    loading ??= new Promise<Api>((resolve, reject) => {
      const script = document.createElement("script");
      script.src = url;
      script.onload = () => whenLoaded(resolve);
      script.onerror = () => reject(new Error(`${url} did not load`));
      document.head.append(script);
      setTimeout(() => reject(new Error(`${url} took too long`)), LOAD_WITHIN_MILLISECONDS);
    }).catch((error: unknown) => {
      loading = null;
      throw error;
    });
    return loading;
  };
}

export function playerFrame(holder: HTMLElement, address: string, title: string): HTMLIFrameElement {
  const frame = document.createElement("iframe");
  frame.title = title;
  frame.allow = "autoplay; encrypted-media; fullscreen";
  frame.src = address;
  holder.replaceChildren(frame);
  return frame;
}

/** Players in other pages tell their position now and then. In between, time goes on. */
export class Playhead {
  private told = 0;
  private toldAt = 0;
  private isMoving = false;

  get position(): number {
    return this.told + (this.isMoving ? performance.now() - this.toldAt : 0);
  }

  move(position: number, isMoving = this.isMoving): void {
    this.told = position;
    this.toldAt = performance.now();
    this.isMoving = isMoving;
  }
}

import { loadYouTubeApi, type YouTubePlayer } from "./youtubeApi";

const VIDEO_ID = /^[A-Za-z0-9_-]{11}$/;
const HOSTS = new Set(["youtube.com", "www.youtube.com", "m.youtube.com", "music.youtube.com", "www.youtube-nocookie.com"]);
const SHORT_HOST = "youtu.be";
/** Addresses like /shorts/abc, where the video follows the first part. */
const PATHS = new Set(["shorts", "embed", "live"]);
const SECOND = 1_000;

/** Finds the video in whatever YouTube puts on the clipboard. */
export function readVideoId(text: string): string | null {
  const pasted = text.trim();
  if (VIDEO_ID.test(pasted)) return pasted;
  const address = pasted.includes("://") ? pasted : `https://${pasted}`;
  if (!URL.canParse(address)) return null;
  const link = new URL(address);
  const [first = "", second = ""] = link.pathname.split("/").filter(Boolean);
  let found: string | null = null;
  if (link.hostname === SHORT_HOST) found = first;
  else if (HOSTS.has(link.hostname)) found = PATHS.has(first) ? second : link.searchParams.get("v");
  return found && VIDEO_ID.test(found) ? found : null;
}

export interface VideoFacts {
  title: string;
  channel: string;
  /** Rounded down, so that the song ends with the video and not after it. */
  durationMilliseconds: number;
}

interface PreviewListener {
  onFacts(facts: VideoFacts): void;
  /** It was removed, or its owner does not let other pages show it. */
  onRefused(): void;
}

/** YouTube's player with one video that waits, and what the player knows about it. */
export class VideoPreview {
  private player: YouTubePlayer | null = null;
  private isDisposed = false;

  constructor(
    private readonly holder: HTMLElement,
    private readonly videoId: string,
    private readonly listener: PreviewListener,
  ) {
    void this.open();
  }

  dispose(): void {
    this.isDisposed = true;
    this.player?.destroy();
    this.holder.replaceChildren();
  }

  private async open(): Promise<void> {
    const api = await loadYouTubeApi().catch(() => null);
    if (this.isDisposed) return;
    if (!api) {
      this.listener.onRefused();
      return;
    }
    const target = document.createElement("div");
    this.holder.replaceChildren(target);
    // Some videos tell their length only once they play.
    const look = () => this.look();
    this.player = new api.Player(target, {
      videoId: this.videoId,
      width: "100%",
      height: "100%",
      playerVars: { autoplay: 0, controls: 1, playsinline: 1, rel: 0, origin: location.origin },
      events: {
        onReady: look,
        onStateChange: look,
        onError: () => !this.isDisposed && this.listener.onRefused(),
        onAutoplayBlocked: () => {},
      },
    });
  }

  private look(): void {
    if (this.isDisposed || !this.player) return;
    const seconds = this.player.getDuration();
    if (!seconds) return;
    const { author = "", title = "" } = this.player.getVideoData?.() ?? {};
    this.listener.onFacts({ title, channel: author, durationMilliseconds: Math.floor(seconds) * SECOND });
  }
}

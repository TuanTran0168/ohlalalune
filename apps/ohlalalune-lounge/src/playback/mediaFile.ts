import type { PlaybackListener, PlaybackSource, PlayerState } from "./playbackSource";
import type { SoundDesk } from "./soundDesk";

interface VoiceTrack {
  frameMilliseconds: number;
  levels: number[];
}

/** With this much loaded ahead, the network is not what a recording waits for. */
const LOADED_AHEAD_SECONDS = 1;

/** A licensed recording from our own server, with or without a picture. */
export class MediaFile implements PlaybackSource {
  state: PlayerState = "buffering";
  isFollowingShow = true;
  isWaitingForGuest = false;

  private voiceTrack: VoiceTrack | null = null;
  private readonly input: MediaElementAudioSourceNode;

  constructor(
    readonly element: HTMLMediaElement,
    url: string,
    voiceTrackUrl: string | undefined,
    desk: SoundDesk,
    private readonly listener: PlaybackListener,
  ) {
    element.preload = "auto";
    element.src = url;
    this.input = desk.context.createMediaElementSource(element);
    this.input.connect(desk.stage);
    element.addEventListener("playing", () => this.become("playing"));
    element.addEventListener("waiting", () => this.become("buffering"));
    // A phone call or another player took the sound. Only the guest brings it back.
    element.addEventListener("pause", () => {
      if (this.state === "failed" || element.ended) return;
      this.isFollowingShow = false;
      this.become("paused");
    });
    element.addEventListener("error", () => {
      if (this.state === "failed") return;
      this.become("failed");
      listener.onFailure("media_unavailable");
    });
    if (voiceTrackUrl) void this.loadVoiceTrack(voiceTrackUrl);
  }

  get position(): number {
    return this.element.currentTime * 1000;
  }

  /** The element shows no buttons of its own. */
  readonly canMissMouse = false;

  get isStarved(): boolean {
    if (this.state !== "buffering") return false;
    const { buffered, currentTime } = this.element;
    for (let index = 0; index < buffered.length; index += 1) {
      if (buffered.start(index) <= currentTime && buffered.end(index) > currentTime + LOADED_AHEAD_SECONDS) return true;
    }
    return false;
  }

  get energy(): number {
    if (!this.voiceTrack) return 0;
    const { frameMilliseconds, levels } = this.voiceTrack;
    return (levels[Math.floor(this.position / frameMilliseconds)] ?? 0) / 100;
  }

  playFrom(position: number): void {
    this.isFollowingShow = true;
    this.element.currentTime = position / 1000;
    this.element.play().catch((error: DOMException) => {
      if (error.name !== "NotAllowedError") return;
      this.isWaitingForGuest = true;
      this.become("paused");
    });
  }

  setVolume(): void {
    // The desk sets the volume of everything that goes through it.
  }

  dispose(): void {
    this.state = "failed";
    this.element.pause();
    this.element.removeAttribute("src");
    this.input.disconnect();
  }

  private become(state: PlayerState): void {
    this.state = state;
    if (state === "playing") this.isWaitingForGuest = false;
    this.listener.onStateChange();
  }

  private async loadVoiceTrack(url: string): Promise<void> {
    // Without it the singer still sings, only with a still mouth.
    const response = await fetch(url).catch(() => null);
    if (response?.ok) this.voiceTrack = (await response.json()) as VoiceTrack;
  }
}

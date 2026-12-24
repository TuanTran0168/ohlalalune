import type { RemoteParticipant, Room as VoiceRoom } from "livekit-client";

import type { VoiceAccess } from "@/api/director";

import { Store } from "./store";

export interface VoiceState {
  status: "idle" | "connecting" | "joined" | "failed";
  isTalking: boolean;
  isMicrophoneRefused: boolean;
  /** Guests whose voice is heard right now. */
  speaking: readonly string[];
}

const IDLE: VoiceState = { status: "idle", isTalking: false, isMicrophoneRefused: false, speaking: [] };
const NORMAL_VOLUME = 1;
/** During a song people whisper, whether they mean to or not. */
const WHISPER_VOLUME = 0.3;

/** The voices of one table. The microphone is off until a button is held. */
export class VoiceCall {
  readonly store = new Store<VoiceState>(IDLE);
  private room: VoiceRoom | null = null;
  /** Grows with every arrival and departure, so that a late answer is noticed. */
  private attempt = 0;
  private volume = NORMAL_VOLUME;
  private blocked: ReadonlySet<string> = new Set();

  constructor(private readonly requestAccess: (tableId: string) => Promise<VoiceAccess>) {}

  async join(tableId: string): Promise<void> {
    if (this.store.read().status === "connecting" || this.room) return;
    const attempt = (this.attempt += 1);
    this.store.change({ ...IDLE, status: "connecting" });
    let room: VoiceRoom | null = null;
    try {
      room = await this.createRoom();
      const { token, url } = await this.requestAccess(tableId);
      // The guest may leave during any of these steps. Nobody may be heard then.
      if (this.attempt === attempt) await room.connect(url, token);
      if (this.attempt !== attempt) {
        void room.disconnect();
        return;
      }
      this.room = room;
      this.adjustAll();
      this.store.change({ status: "joined" });
    } catch (error) {
      void room?.disconnect();
      if (this.attempt !== attempt) return;
      this.store.change({ status: "failed" });
      throw error;
    }
  }

  leave(): void {
    const { room } = this;
    this.attempt += 1;
    this.room = null;
    void room?.disconnect();
    this.store.change(IDLE);
  }

  private async createRoom(): Promise<VoiceRoom> {
    // Large, and most guests never use it.
    const { Room, RoomEvent } = await import("livekit-client");
    const room = new Room({
      audioCaptureDefaults: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
    });
    return room
      .on(RoomEvent.TrackSubscribed, (track, _, participant) => {
        track.attach();
        this.adjust(participant);
      })
      .on(RoomEvent.TrackUnsubscribed, (track) => {
        for (const element of track.detach()) element.remove();
      })
      .on(RoomEvent.ActiveSpeakersChanged, (speakers) => {
        if (this.room === room) this.store.change({ speaking: speakers.map((speaker) => speaker.identity) });
      })
      .on(RoomEvent.Disconnected, () => {
        if (this.room === room) this.leave();
      });
  }

  async talk(isTalking: boolean): Promise<void> {
    if (!this.room || this.store.read().status !== "joined") return;
    this.store.change({ isTalking });
    try {
      await this.room.localParticipant.setMicrophoneEnabled(isTalking);
      // The button may have been released while the browser asked for the microphone.
      if (isTalking && !this.store.read().isTalking) await this.room?.localParticipant.setMicrophoneEnabled(false);
    } catch {
      this.store.change({ isTalking: false, isMicrophoneRefused: true });
    }
  }

  setWhispering(isWhispering: boolean): void {
    this.volume = isWhispering ? WHISPER_VOLUME : NORMAL_VOLUME;
    this.adjustAll();
  }

  setBlocked(guestIds: ReadonlySet<string>): void {
    this.blocked = guestIds;
    this.adjustAll();
  }

  private adjustAll(): void {
    for (const participant of this.room?.remoteParticipants.values() ?? []) this.adjust(participant);
  }

  private adjust(participant: RemoteParticipant): void {
    participant.setVolume(this.blocked.has(participant.identity) ? 0 : this.volume);
  }
}

import type { ClientMessage, RoomPulse, ServerMessageOf, StageContent, StageCue, TableView } from "@ohlalalune/contracts";

import type { Store } from "./store";

export type GestureKey = Extract<ClientMessage, { type: "gesture" }>["data"]["key"];
export type PlaybackReport = Extract<ClientMessage, { type: "playback_report" }>["data"];

export interface EveningState {
  cue: StageCue | null;
  content: StageContent | null;
  pulse: RoomPulse;
  /** Who looks, as the others at the table know them. */
  guestId: string | null;
  table: TableView | null;
  reportIntervalMilliseconds: number;
}

/** Things that happen once and are not worth remembering. */
export interface EveningEvents {
  /** The backend knows nothing of what this guest did before. */
  onWelcome(): void;
  onSeek(instruction: ServerMessageOf<"playback_instruction">["data"]): void;
  onTableGesture(gesture: ServerMessageOf<"table_gesture">["data"]): void;
  onPulse(pulse: RoomPulse, sentAtMilliseconds: number): void;
}

/** What the room performs: a show that goes on now, or the memory of one. */
export interface Evening {
  readonly store: Pick<Store<EveningState>, "read">;
  serverNow(): number;
  listen(events: Partial<EveningEvents>): () => void;
  gesture(key: GestureKey, isActive?: boolean): void;
  report(data: PlaybackReport): void;
}

export const EMPTY_PULSE: RoomPulse = { gestures: {} };

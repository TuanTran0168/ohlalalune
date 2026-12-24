import type {
  ChatEntry,
  ClientMessage,
  RoomPulse,
  ServerMessage,
  ServerMessageOf,
  StageContent,
  StageCue,
  TableView,
} from "@ohlalalune/contracts";

import type { Director } from "@/api/director";

import { Connection, type ConnectionState } from "./connection";
import { isAtLeastAsNew } from "./cue";
import { ServerClock } from "./serverClock";
import { Store } from "./store";

export type GestureKey = Extract<ClientMessage, { type: "gesture" }>["data"]["key"];
export type PlaybackReport = Extract<ClientMessage, { type: "playback_report" }>["data"];
export type ChatScope = ChatEntry["scope"];

export interface VisitState {
  connection: ConnectionState;
  refusal: string | null;
  cue: StageCue | null;
  content: StageContent | null;
  guestId: string | null;
  displayName: string;
  canChat: boolean;
  table: TableView | null;
  pulse: RoomPulse;
  chat: readonly ChatEntry[];
  /** Why the last message was not sent. */
  chatRejection: string | null;
  reportIntervalMilliseconds: number;
}

/** Things that happen once and are not worth remembering. */
export interface VisitEvents {
  onSeek(instruction: ServerMessageOf<"playback_instruction">["data"]): void;
  onTableGesture(gesture: ServerMessageOf<"table_gesture">["data"]): void;
  onPulse(pulse: RoomPulse, sentAtMilliseconds: number): void;
}

/** One handler for each kind of message that changes what the guest sees. */
type Handlers = { [Type in ServerMessage["type"]]?: (data: ServerMessageOf<Type>["data"], sentAtMilliseconds: number) => void };

const EMPTY_PULSE: RoomPulse = { gestures: {} };
const DEFAULT_REPORT_INTERVAL = 5_000;
const POLL_EVERY = 10_000;
const REMEMBERED_MESSAGES = 200;

/**
 * One guest's stay at one show: everything the page knows, and everything the
 * guest can do. When the WebSocket is down it asks the Director every ten
 * seconds, so that the show can still be watched.
 */
export class Visit {
  readonly clock = new ServerClock();
  readonly store = new Store<VisitState>({
    connection: "connecting",
    refusal: null,
    cue: null,
    content: null,
    guestId: null,
    displayName: "",
    canChat: false,
    table: null,
    pulse: EMPTY_PULSE,
    chat: [],
    chatRejection: null,
    reportIntervalMilliseconds: DEFAULT_REPORT_INTERVAL,
  });

  readonly serverNow = (): number => this.clock.serverNow();

  private notice: string | null = null;
  private readonly connection: Connection;
  private readonly listeners = new Set<Partial<VisitEvents>>();
  private poll: ReturnType<typeof setInterval> | undefined;

  constructor(
    readonly showId: string,
    private readonly director: Director,
  ) {
    this.connection = new Connection(showId, director, this.clock, {
      onState: (connection, reason) => this.handleConnection(connection, reason),
      onMessage: ({ data, serverTimeMilliseconds, type }) =>
        (this.handlers[type] as ((data: unknown, sentAt: number) => void) | undefined)?.(data, serverTimeMilliseconds),
    });
  }

  /** Reads the stage without a WebSocket: enough to draw the entrance. */
  async peek(): Promise<void> {
    const { content, cue, serverTimeMilliseconds } = await this.director.readStage(this.showId);
    this.clock.guess(serverTimeMilliseconds);
    this.hold(cue, content);
  }

  enter(): void {
    this.connection.open();
  }

  leave(): void {
    this.connection.close();
    clearInterval(this.poll);
    this.listeners.clear();
  }

  listen(events: Partial<VisitEvents>): () => void {
    this.listeners.add(events);
    return () => this.listeners.delete(events);
  }

  gesture(key: GestureKey, isActive?: boolean): void {
    this.connection.send({ type: "gesture", data: isActive === undefined ? { key } : { key, isActive } });
  }

  say(scope: ChatScope, text: string): boolean {
    this.store.change({ chatRejection: null });
    return this.connection.send({ type: "chat_message", data: { clientMessageId: crypto.randomUUID(), scope, text } });
  }

  report(data: PlaybackReport): void {
    this.connection.send({ type: "playback_report", data });
  }

  hideMessagesOf(guestId: string): void {
    this.store.change({ chat: this.store.read().chat.filter((entry) => entry.guestId !== guestId) });
  }

  setTable(table: TableView | null): void {
    this.store.change({ table });
  }

  /** Words for later: the guest is still walking in. */
  setNotice(words: string): void {
    this.notice = words;
  }

  takeNotice(): string | null {
    const { notice } = this;
    this.notice = null;
    return notice;
  }

  renewAdmission(): void {
    this.connection.renew();
  }

  private handleConnection(connection: ConnectionState, reason?: string): void {
    this.store.change({ connection, refusal: reason ?? null });
    if (connection === "open" || connection === "refused") {
      clearInterval(this.poll);
      this.poll = undefined;
    } else if (connection === "lost" && !this.poll) {
      this.poll = setInterval(() => void this.peek().catch(() => {}), POLL_EVERY);
    }
  }

  private hold(cue: StageCue, content?: StageContent): void {
    const held = this.store.read();
    if (!isAtLeastAsNew(cue, held.cue)) return;
    this.store.change(content ? { cue, content } : { cue });
  }

  private emit<Name extends keyof VisitEvents>(name: Name, ...news: Parameters<VisitEvents[Name]>): void {
    for (const listener of this.listeners)
      (listener[name] as ((...news: Parameters<VisitEvents[Name]>) => void) | undefined)?.(...news);
  }

  private readonly handlers: Handlers = {
    welcome: (data, sentAt) => {
      this.hold(data.cue, data.content);
      this.store.change({
        guestId: data.guestId,
        displayName: data.displayName,
        canChat: data.canChat,
        table: data.table ?? null,
        pulse: data.pulse,
        chat: data.recentChat,
        reportIntervalMilliseconds: data.reportIntervalMilliseconds,
      });
      this.emit("onPulse", data.pulse, sentAt);
    },
    stage_cue: (cue) => this.hold(cue),
    stage_content: (content) => this.store.change({ content }),
    playback_instruction: (data) => this.emit("onSeek", data),
    table: ({ table }) => this.store.change({ table: table ?? null }),
    room_pulse: (pulse, sentAt) => {
      this.store.change({ pulse });
      this.emit("onPulse", pulse, sentAt);
    },
    table_gesture: (data) => this.emit("onTableGesture", data),
    chat_message: (entry) => {
      const { chat } = this.store.read();
      if (chat.some((known) => known.chatMessageId === entry.chatMessageId)) return;
      this.store.change({ chat: [...chat, entry].slice(-REMEMBERED_MESSAGES) });
    },
    chat_rejected: ({ reason }) => this.store.change({ chatRejection: reason }),
    chat_removed: ({ chatMessageIds }) =>
      this.store.change({ chat: this.store.read().chat.filter((entry) => !chatMessageIds.includes(entry.chatMessageId)) }),
    client_tuning: (data) => this.store.change(data),
  };
}

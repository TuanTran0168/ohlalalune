import type { ClientMessage, ServerMessage } from "@ohlalalune/contracts";

import { type Admission, type Director, RefusedError } from "@/api/director";

import { waitBefore } from "./backoff";
import { SAMPLES_PER_ROUND, type ServerClock } from "./serverClock";

export type ConnectionState = "connecting" | "open" | "lost" | "refused";

export interface ConnectionListener {
  onAdmission(admission: Admission): void;
  onState(state: ConnectionState, reason?: string): void;
  onMessage(message: ServerMessage): void;
}

const CLOCK_ROUND_EVERY = 60_000;
const CLOCK_SAMPLE_EVERY = 150;
/** Without any answer for this long, the connection is considered dead. */
const SILENT_FOR = 75_000;
/** Longer than the backend itself waits for a show it has not heard of yet. */
const WELCOMED_WITHIN = 15_000;
const LOOK_EVERY = 5_000;
/** Trying again cannot help with these. */
const FINAL_REFUSALS = new Set(["too_many_connections", "show_over", "ticket_required"]);
const ASK_AGAIN_AFTER = new Set(["unauthenticated", "show_not_found"]);

/**
 * Keeps one WebSocket open. The admission is kept and used again, so a guest
 * can come back even while every Director is down.
 */
export class Connection {
  private socket: WebSocket | null = null;
  private admission: Admission | null = null;
  private attempt = 0;
  private isClosed = false;
  private heardAt = 0;
  private timers: ReturnType<typeof setTimeout>[] = [];
  private retry: ReturnType<typeof setTimeout> | undefined;

  constructor(
    private readonly showId: string,
    private readonly director: Director,
    private readonly clock: ServerClock,
    private readonly listener: ConnectionListener,
  ) {}

  open(): void {
    void this.connect();
  }

  send(message: ClientMessage): boolean {
    if (this.socket?.readyState !== WebSocket.OPEN) return false;
    this.socket.send(JSON.stringify(message));
    return true;
  }

  /** Comes back with a new admission, for a new name or a right to chat. */
  renew(): void {
    this.admission = null;
    this.reconnect();
  }

  close(): void {
    this.isClosed = true;
    clearTimeout(this.retry);
    this.stopTimers();
    this.socket?.close();
    this.socket = null;
  }

  private async connect(): Promise<void> {
    if (this.isClosed) return;
    this.listener.onState("connecting");
    try {
      const isExpired = this.admission && this.admission.expiresAtMilliseconds <= this.clock.serverNow();
      if (!this.admission || isExpired) {
        this.admission = await this.director.admit(this.showId);
        this.listener.onAdmission(this.admission);
      }
    } catch (error) {
      if (error instanceof RefusedError && (error.status === 404 || FINAL_REFUSALS.has(error.code))) {
        this.refuse(error.code);
        return;
      }
      this.tryAgain();
      return;
    }
    if (this.isClosed || !this.admission) return;
    this.openSocket(this.admission.admissionToken);
  }

  private openSocket(admissionToken: string): void {
    const socket = new WebSocket(`${location.protocol === "https:" ? "wss" : "ws"}://${location.host}/live`);
    this.socket = socket;
    this.heardAt = performance.now();
    // A network may swallow a connection without ever closing it.
    this.stopTimers();
    this.timers.push(setTimeout(() => this.abandon(), WELCOMED_WITHIN));
    socket.onopen = () => socket.send(JSON.stringify({ type: "authenticate", data: { admissionToken } } satisfies ClientMessage));
    socket.onmessage = (event: MessageEvent<string>) => {
      if (this.socket !== socket) return;
      this.heardAt = performance.now();
      this.handle(JSON.parse(event.data) as ServerMessage);
    };
    socket.onclose = () => {
      if (this.socket === socket) this.abandon();
    };
  }

  /** Gives this socket up and waits a little longer than last time. */
  private abandon(): void {
    const { socket } = this;
    this.socket = null;
    this.stopTimers();
    socket?.close();
    this.tryAgain();
  }

  private handle(message: ServerMessage): void {
    this.clock.guess(message.serverTimeMilliseconds);
    if (message.type === "clock_pong") {
      const { clientSentAtMilliseconds, serverReceivedAtMilliseconds } = message.data;
      this.clock.addSample(
        clientSentAtMilliseconds,
        serverReceivedAtMilliseconds,
        message.serverTimeMilliseconds,
        this.clock.localTime(),
      );
      return;
    }
    if (message.type === "welcome") {
      this.attempt = 0;
      this.startTimers();
      this.listener.onState("open");
    }
    if (message.type === "reconnect_soon") {
      this.timers.push(setTimeout(() => this.reconnect(), message.data.afterMilliseconds));
      return;
    }
    if (message.type === "error") {
      // Only the Director knows for certain; it is asked again on the next try.
      if (ASK_AGAIN_AFTER.has(message.data.code)) this.admission = null;
      else if (FINAL_REFUSALS.has(message.data.code)) {
        this.refuse(message.data.code);
        return;
      }
    }
    this.listener.onMessage(message);
  }

  private reconnect(): void {
    const { socket } = this;
    this.socket = null;
    this.stopTimers();
    clearTimeout(this.retry);
    socket?.close();
    void this.connect();
  }

  private refuse(reason: string): void {
    this.close();
    this.listener.onState("refused", reason);
  }

  private tryAgain(): void {
    if (this.isClosed) return;
    this.listener.onState("lost");
    clearTimeout(this.retry);
    this.retry = setTimeout(() => void this.connect(), waitBefore(this.attempt));
    this.attempt += 1;
  }

  private startTimers(): void {
    this.stopTimers();
    this.measureClock();
    this.timers.push(
      setInterval(() => this.measureClock(), CLOCK_ROUND_EVERY),
      setInterval(() => {
        // A laptop that slept, or a phone that changed network.
        if (performance.now() - this.heardAt > SILENT_FOR) this.reconnect();
      }, LOOK_EVERY),
    );
  }

  private measureClock(): void {
    this.clock.startRound();
    for (let sample = 0; sample < SAMPLES_PER_ROUND; sample += 1) {
      const ask = () => this.send({ type: "clock_ping", data: { clientSentAtMilliseconds: Math.round(this.clock.localTime()) } });
      this.timers.push(setTimeout(ask, sample * CLOCK_SAMPLE_EVERY));
    }
  }

  private stopTimers(): void {
    // Timeouts and intervals share one list of ids in every browser.
    for (const timer of this.timers) clearTimeout(timer);
    this.timers = [];
  }
}

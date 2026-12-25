import type { StageContent, StageCue } from "@ohlalalune/contracts";

import { ServerClock } from "./serverClock";

interface StageAnswer {
  serverTimeMilliseconds: number;
  cue: StageCue;
  content: StageContent;
}

/** A change by the stage manager is seen after this long at the latest. */
const ASK_AT_LEAST_EVERY = 60_000;
/** The next segment begins for everybody at once; the questions about it need not. */
const SPREAD = 4_000;
const TRY_AGAIN_AFTER = 15_000;

/**
 * What is on stage in a show that this guest has not entered: enough to look
 * through the window, without a WebSocket and without being counted.
 */
export class OpenStage {
  private readonly clock = new ServerClock();
  private held: Pick<StageAnswer, "cue" | "content"> | null = null;
  private timer: ReturnType<typeof setTimeout> | undefined;
  private isClosed = false;

  constructor(private readonly readStage: () => Promise<StageAnswer>) {
    void this.ask();
  }

  readonly serverNow = (): number => this.clock.serverNow();

  read(): Pick<StageAnswer, "cue" | "content"> | null {
    return this.held;
  }

  close(): void {
    this.isClosed = true;
    clearTimeout(this.timer);
  }

  private async ask(): Promise<void> {
    let wait = TRY_AGAIN_AFTER;
    try {
      const { content, cue, serverTimeMilliseconds } = await this.readStage();
      this.clock.guess(serverTimeMilliseconds);
      this.held = { content, cue };
      const untilNext = cue.next ? cue.next.startsAtMilliseconds - serverTimeMilliseconds + Math.random() * SPREAD : Infinity;
      wait = Math.min(ASK_AT_LEAST_EVERY, Math.max(SPREAD, untilNext));
    } catch {
      // What was seen last stays in the window.
    }
    if (!this.isClosed) this.timer = setTimeout(() => void this.ask(), wait);
  }
}

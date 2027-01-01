import { ServerClock } from "./serverClock";
import { Store } from "./store";

/** A guest may stay in a music room for days, and the staff may change its mind. */
const ASK_EVERY = 10 * 60_000;

/** Nobody waits longer than this in a dark room to see how it is decorated. */
const PATIENCE = 2_500;

export interface Held<Plan> {
  plan: Plan;
  isSettled: boolean;
}

/** What the staff decided for days to come. It stays up to date for as long as somebody follows it. */
export class Calendar<Plan extends object> {
  /** `isSettled` once there is an answer, or none came in time. */
  readonly store: Store<Held<Plan>>;
  private readonly clock = new ServerClock();
  private followers = 0;
  private timer: ReturnType<typeof setInterval> | undefined;

  constructor(
    nothingPlanned: Plan,
    private readonly readPlan: () => Promise<Plan & { serverTimeMilliseconds: number }>,
  ) {
    this.store = new Store({ plan: nothingPlanned, isSettled: false });
  }

  /** Stays up to date until the returned function is called. */
  follow(): () => void {
    this.followers += 1;
    if (this.followers === 1) {
      void this.ask();
      if (!this.store.read().isSettled) setTimeout(() => this.settle(), PATIENCE);
      this.timer = setInterval(() => void this.ask(), ASK_EVERY);
    }
    let isFollowing = true;
    return () => {
      if (!isFollowing) return;
      isFollowing = false;
      this.followers -= 1;
      if (this.followers === 0) clearInterval(this.timer);
    };
  }

  serverNow(): number {
    return this.clock.serverNow();
  }

  private async ask(): Promise<void> {
    try {
      const plan = await this.readPlan();
      this.clock.guess(plan.serverTimeMilliseconds);
      this.keep({ plan, isSettled: true });
    } catch {
      // What was known stays.
      this.settle();
    }
  }

  private settle(): void {
    if (!this.store.read().isSettled) this.keep({ isSettled: true });
  }

  protected keep(changes: Partial<Held<Plan>>): void {
    this.store.change(changes);
  }
}

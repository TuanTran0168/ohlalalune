import type { Season } from "@/api/director";

import { ServerClock } from "./serverClock";
import { Store } from "./store";

type SeasonKey = Season["seasonKey"];

/** A guest may stay in a music room for days, and the staff may change its mind. */
const ASK_EVERY = 10 * 60_000;

interface SeasonsAnswer {
  serverTimeMilliseconds: number;
  seasons: Season[];
}

/** Knows when the lounge is decorated. Without an answer it is an ordinary day. */
export class SeasonCalendar {
  readonly store = new Store<{ seasons: readonly Season[] }>({ seasons: [] });
  private readonly clock = new ServerClock();
  private followers = 0;
  private timer: ReturnType<typeof setInterval> | undefined;

  constructor(private readonly readSeasons: () => Promise<SeasonsAnswer>) {}

  /** Stays up to date until the returned function is called. */
  follow(): () => void {
    this.followers += 1;
    if (this.followers === 1) {
      void this.ask();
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

  readonly keyAt = (atMilliseconds: number): SeasonKey | null =>
    this.store
      .read()
      .seasons.find(
        ({ endsAtMilliseconds, startsAtMilliseconds }) =>
          startsAtMilliseconds <= atMilliseconds && atMilliseconds < endsAtMilliseconds,
      )?.seasonKey ?? null;

  keyNow(): SeasonKey | null {
    return this.keyAt(this.clock.serverNow());
  }

  private async ask(): Promise<void> {
    try {
      const { seasons, serverTimeMilliseconds } = await this.readSeasons();
      this.clock.guess(serverTimeMilliseconds);
      this.store.change({ seasons });
    } catch {
      // The decorations that are up stay up.
    }
  }
}

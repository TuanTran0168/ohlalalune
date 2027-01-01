import type { director, Season } from "@/api/director";

import { Calendar } from "./calendar";

/** Knows when the lounge is decorated. Without an answer it is an ordinary day. */
export class SeasonCalendar extends Calendar<{ seasons: readonly Season[] }> {
  constructor(readSeasons: typeof director.listSeasons) {
    super({ seasons: [] }, readSeasons);
  }

  readonly keyAt = (atMilliseconds: number): Season["seasonKey"] | null =>
    this.store
      .read()
      .plan.seasons.find(
        ({ endsAtMilliseconds, startsAtMilliseconds }) =>
          startsAtMilliseconds <= atMilliseconds && atMilliseconds < endsAtMilliseconds,
      )?.seasonKey ?? null;

  keyNow(): Season["seasonKey"] | null {
    return this.keyAt(this.serverNow());
  }
}

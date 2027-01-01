import type { director, ThemeChange } from "@/api/director";

import { Calendar, type Held } from "./calendar";

/** The timers of a browser fire at once when they are asked to wait for longer than this. */
const LONGEST_WAIT = 24 * 60 * 60_000;

interface Themes {
  changes: readonly ThemeChange[];
}

/** The newest change is the last one, because they are in the order in which they start. */
export const ownThemeAt = (
  changes: readonly ThemeChange[],
  showId: string | undefined,
  atMilliseconds: number,
): string | undefined =>
  changes.findLast((change) => change.showId === showId && change.startsAtMilliseconds <= atMilliseconds)?.themeKey;

/** A room without a theme of its own follows the house. `null` is the usual theme. */
export const wornAt = (changes: readonly ThemeChange[], showId: string | null, atMilliseconds: number): string | null =>
  (showId === null ? undefined : ownThemeAt(changes, showId, atMilliseconds)) ??
  ownThemeAt(changes, undefined, atMilliseconds) ??
  null;

/** Knows what the house and each room are drawn with, at any moment. */
export class ThemeCalendar extends Calendar<Themes> {
  private nextChange: ReturnType<typeof setTimeout> | undefined;

  constructor(readThemes: typeof director.listThemes) {
    super({ changes: [] }, readThemes);
  }

  keyAt(showId: string | null, atMilliseconds: number): string | null {
    return wornAt(this.store.read().plan.changes, showId, atMilliseconds);
  }

  /** What the house wears now. */
  keyNow(): string | null {
    return this.keyAt(null, this.serverNow());
  }

  /** Whoever looks at the store hears of a change when it starts, and not with the next answer. */
  protected override keep(changes: Partial<Held<Themes>>): void {
    super.keep(changes);
    clearTimeout(this.nextChange);
    const now = this.serverNow();
    const next = this.store.read().plan.changes.find(({ startsAtMilliseconds }) => startsAtMilliseconds > now);
    if (!next) return;
    this.nextChange = setTimeout(() => this.keep({}), Math.min(next.startsAtMilliseconds - now, LONGEST_WAIT));
  }
}

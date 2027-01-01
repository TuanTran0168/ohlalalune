/**
 * The shortest time between two frames. The first is for a stage in full
 * motion: a screen of 60 Hz draws every time, and one of 165 Hz every second
 * time. What lies between is nothing anybody sees, but it is work.
 */
const FRAME_MILLISECONDS = [10.5, 30, 60] as const;
/** A recording needs a moment after every jump. Longer than this, it gets no turn. */
const PATIENCE_MILLISECONDS = 500;
/** Until what the stage gave up can be heard. */
const RELIEF_MILLISECONDS = 1_500;

/**
 * Says when to draw. A browser decodes recordings and draws the stage in the
 * same process, so a stage that draws too much makes the music stop. The music
 * goes first: the stage draws less until the song is over.
 */
export class FramePace {
  private drawnAt = Number.NEGATIVE_INFINITY;
  private starvedSince: number | null = null;
  private givenWay = 0;

  isDue(now: number, isStarved: boolean): boolean {
    this.giveWay(now, isStarved);
    if (now - this.drawnAt < (FRAME_MILLISECONDS[this.givenWay] ?? 0)) return false;
    this.drawnAt = now;
    return true;
  }

  /** The next song may be easier to play. */
  startAgain(): void {
    this.givenWay = 0;
    this.starvedSince = null;
  }

  private giveWay(now: number, isStarved: boolean): void {
    if (!isStarved) {
      this.starvedSince = null;
      return;
    }
    this.starvedSince ??= now;
    if (now - this.starvedSince < PATIENCE_MILLISECONDS || this.givenWay === FRAME_MILLISECONDS.length - 1) return;
    this.givenWay += 1;
    this.starvedSince = now + RELIEF_MILLISECONDS - PATIENCE_MILLISECONDS;
  }
}

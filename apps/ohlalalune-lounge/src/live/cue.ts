import type { CueSegment, StageCue } from "@ohlalalune/contracts";

/** Compares two cues by revision, round and segment. */
export function isAtLeastAsNew(cue: StageCue, held: StageCue | null): boolean {
  if (!held) return true;
  for (const [index, value] of cue.order.entries()) {
    const other = held.order[index] ?? 0;
    if (value !== other) return value > other;
  }
  return true;
}

/**
 * What is on stage now. The held cue also says what comes next, so the show
 * goes on in time while the connection is down.
 */
export function segmentAt(cue: StageCue, serverNow: number): CueSegment {
  return cue.next && serverNow >= cue.next.startsAtMilliseconds ? cue.next : cue.current;
}

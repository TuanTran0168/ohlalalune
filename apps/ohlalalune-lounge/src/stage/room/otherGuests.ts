import { GESTURES, type RoomPulse } from "@ohlalalune/contracts";

import type { GestureKey } from "@/live/evening";
import { clamp } from "@/stage/drawing/numbers";

/** Realtime calls half of the fastest allowed pace the whole room joining in. */
const FULL_INTENSITY = 0.5;
/** Realtime counts the claps of this long. */
const PACE_MILLISECONDS = 1_000;

function fullPaceOf(key: GestureKey): number {
  const limit = GESTURES.find((gesture) => gesture.key === key)?.limit;
  return limit ? (limit.count / limit.perMilliseconds) * 1_000 * FULL_INTENSITY : 1;
}

const FULL_CLAPS = fullPaceOf("clap");
const FULL_CHEERS = fullPaceOf("cheer");

/** What this guest does at the moment, which the pulse of the room contains too. */
export interface OwnPart {
  /** How often in the last second. */
  claps: number;
  cheers: number;
  isPhoneLit: boolean;
  isSwaying: boolean;
}

/** What everybody else does, each from 0 to 1. */
export interface OthersPart {
  clapping: number;
  cheering: number;
  phones: number;
  swaying: number;
}

export const NOBODY_MOVES: OthersPart = { clapping: 0, cheering: 0, phones: 0, swaying: 0 };

/**
 * Takes this guest out of the pulse. Otherwise somebody who sits alone would see
 * the whole crowd do what only they did.
 */
export function withoutOwnPart({ audienceCount, gestures }: RoomPulse, own: OwnPart): OthersPart {
  const without = (level: number, ownLevel: number) => {
    if (audienceCount === undefined) return level; // nobody can say how much of it is theirs
    if (audienceCount <= 1) return 0;
    return clamp((level * audienceCount - ownLevel) / (audienceCount - 1), 0, 1);
  };
  return {
    clapping: without(gestures.clap?.rate ?? 0, own.claps / FULL_CLAPS),
    cheering: without(gestures.cheer?.rate ?? 0, own.cheers / FULL_CHEERS),
    phones: without(gestures.phone_light?.share ?? 0, Number(own.isPhoneLit)),
    swaying: without(gestures.sway?.share ?? 0, Number(own.isSwaying)),
  };
}

/** Counts how often something was done in the last second. */
export class Pace {
  private times: number[] = [];

  add(now: number): void {
    this.times.push(now);
  }

  at(now: number): number {
    this.times = this.times.filter((time) => now - time < PACE_MILLISECONDS);
    return this.times.length;
  }
}

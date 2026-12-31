import type { RoomPulse, StageCue } from "@ohlalalune/contracts";

import type { Moment, ShowMemory } from "@/api/director";
import { clamp } from "@/stage/drawing/numbers";

import { EMPTY_PULSE, type Evening, type EveningEvents, type EveningState } from "./evening";
import { localNow } from "./serverClock";
import { Store } from "./store";

/** The guest is still walking in while the lights go out. */
const LEAD_IN_MILLISECONDS = 3_000;
const LOOK_EVERY = 250;
/** Each moment tells about this long. */
const MOMENT_MILLISECONDS = 2_000;
const NO_REPORTS = Number.POSITIVE_INFINITY;

export interface MemoryState extends EveningState {
  /** How far into the evening the guest is. */
  positionMilliseconds: number;
}

/**
 * An evening that is over, lived through again. It has the clock of that night,
 * the cues that the Director worked out and what the room did, and tells nobody.
 */
export class Memory implements Evening {
  readonly store: Store<MemoryState>;
  readonly startsAt: number;
  readonly durationMilliseconds: number;
  /** Local time minus the time of that night; `null` until the guest comes in. */
  private distance: number | null = null;
  /** The moment that is felt, `null` in a quiet one, `undefined` when nothing was told yet. */
  private pulseAt: number | null | undefined = null;
  private timer: ReturnType<typeof setInterval> | undefined;
  private readonly listeners = new Set<Partial<EveningEvents>>();

  constructor(
    readonly evening: ShowMemory,
    private readonly now: () => number = localNow,
  ) {
    const first = evening.cues[0]?.current.startsAtMilliseconds ?? 0;
    this.startsAt = first;
    this.durationMilliseconds = Math.max(1, (evening.cues.at(-1)?.current.startsAtMilliseconds ?? first) - first);
    this.store = new Store<MemoryState>({
      cue: evening.cues[0] ?? null,
      content: evening.content,
      pulse: EMPTY_PULSE,
      guestId: null,
      table: null,
      reportIntervalMilliseconds: NO_REPORTS,
      positionMilliseconds: 0,
    });
  }

  readonly serverNow = (): number => (this.distance === null ? this.startsAt : this.now() - this.distance);

  enter(): void {
    this.distance = this.now() - this.startsAt + LEAD_IN_MILLISECONDS;
    this.timer ??= setInterval(() => this.look(), LOOK_EVERY);
  }

  leave(): void {
    clearInterval(this.timer);
    this.timer = undefined;
    this.listeners.clear();
  }

  jump(positionMilliseconds: number): void {
    const at = this.startsAt + clamp(positionMilliseconds, 0, this.durationMilliseconds);
    this.distance = this.now() - at;
    this.pulseAt = undefined;
    this.look();
    const segment = this.store.read().cue?.current;
    if (!segment) return;
    for (const listener of this.listeners) {
      listener.onSeek?.({
        action: "seek",
        segmentId: segment.segmentId,
        positionMilliseconds: at - segment.startsAtMilliseconds,
        atServerTimeMilliseconds: at,
      });
    }
  }

  listen(events: Partial<EveningEvents>): () => void {
    this.listeners.add(events);
    return () => this.listeners.delete(events);
  }

  /** What is done now does not change what happened then. */
  gesture(): void {}
  report(): void {}

  /** Brings what is held in line with the clock. */
  look(): void {
    const now = this.serverNow();
    const { cues, moments } = this.evening;
    this.store.change({
      cue: cueAt(cues, now),
      positionMilliseconds: clamp(now - this.startsAt, 0, this.durationMilliseconds),
    });
    const moment = lastBefore(moments, now, ({ atMilliseconds }) => atMilliseconds);
    const isFelt = moment !== null && now < moment.atMilliseconds + MOMENT_MILLISECONDS;
    const feltAt = isFelt ? moment.atMilliseconds : null;
    if (feltAt === this.pulseAt) return;
    this.pulseAt = feltAt;
    const audienceCount = moment?.pulse.audienceCount;
    const quiet: RoomPulse = { ...EMPTY_PULSE, ...(audienceCount !== undefined && { audienceCount }) };
    const pulse = isFelt ? moment.pulse : quiet;
    this.store.change({ pulse });
    for (const listener of this.listeners) listener.onPulse?.(pulse, feltAt ?? now);
  }
}

const cueAt = (cues: StageCue[], now: number): StageCue | null =>
  lastBefore(cues, now, ({ current }) => current.startsAtMilliseconds) ?? cues[0] ?? null;

/** The list is in order of time. */
function lastBefore<Item>(items: Item[], now: number, timeOf: (item: Item) => number): Item | null {
  let [low, high] = [0, items.length];
  while (low < high) {
    const middle = (low + high) >> 1;
    const item = items[middle];
    if (item !== undefined && timeOf(item) <= now) low = middle + 1;
    else high = middle;
  }
  return items[low - 1] ?? null;
}

/** A light in the air says less than hands that clap. */
const WARMTH_OF_SHARE = 0.6;

/** How warm the room was in each of `columns` equal parts, from 0 to 1. */
export function warmthOf(moments: Moment[], startsAt: number, durationMilliseconds: number, columns: number): number[] {
  const warmth = Array.from({ length: columns }, () => 0);
  for (const { atMilliseconds, pulse } of moments) {
    const column = Math.floor(((atMilliseconds - startsAt) / durationMilliseconds) * columns);
    const felt = Object.values(pulse.gestures).map(({ rate, share }) => Math.max(rate ?? 0, (share ?? 0) * WARMTH_OF_SHARE));
    if (column >= 0 && column < columns) warmth[column] = Math.max(warmth[column] ?? 0, ...felt);
  }
  return warmth;
}

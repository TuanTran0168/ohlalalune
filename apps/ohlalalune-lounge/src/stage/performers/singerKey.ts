import type { CueSegment } from "@ohlalalune/contracts";

export type SingerKey = NonNullable<CueSegment["singerKey"]>;

/** Shows from before the house had two singers do not name one. */
export const singerOf = (segment: CueSegment): SingerKey => segment.singerKey ?? "woman";

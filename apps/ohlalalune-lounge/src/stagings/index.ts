import type { CueSegment } from "@ohlalalune/contracts";

import type { StageArrangement } from "@/room/layout";

export type StagingMode = NonNullable<CueSegment["stagingMode"]>;

/** One way of putting a song on stage. */
export interface Staging {
  arrangement: StageArrangement;
  hasSinger: boolean;
  /** The recording fades into the room instead of hanging in a frame. */
  isBlended: boolean;
}

const STAGINGS: Record<StagingMode, Staging> = {
  big_screen: { arrangement: "screen_only", hasSinger: false, isBlended: false },
  singer_beside_screen: { arrangement: "singer_beside_screen", hasSinger: true, isBlended: false },
  singer_solo: { arrangement: "singer_only", hasSinger: true, isBlended: false },
  blended_video: { arrangement: "screen_only", hasSinger: false, isBlended: true },
  band_interlude: { arrangement: "singer_only", hasSinger: false, isBlended: false },
};

/** Between songs the singer stands alone on stage and talks to the room. */
const BETWEEN_SONGS: Staging = { arrangement: "singer_only", hasSinger: true, isBlended: false };

export const findStaging = (mode: StagingMode | undefined): Staging => (mode ? STAGINGS[mode] : BETWEEN_SONGS);

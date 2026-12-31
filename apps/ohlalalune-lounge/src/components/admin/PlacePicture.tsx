"use client";

import { PlacePoster } from "@/components/common/PlacePoster";
import { useSeason } from "@/components/common/useSeason";
import type { SceneryKey } from "@/stage/sceneries";
import type { StageLook } from "@/stage/stageLook";

/** The staff see every place in the same light. */
export const HOUSE_ACCENT = "#ffb56b";

interface PlacePictureProps {
  sceneryKey: SceneryKey;
  atMilliseconds?: number | undefined;
  look?: StageLook;
}

/** A place, decorated as it will be at that moment, or as it is now. */
export function PlacePicture({ atMilliseconds, look, sceneryKey }: PlacePictureProps) {
  const seasonKey = useSeason(atMilliseconds);
  return <PlacePoster sceneryKey={sceneryKey} accentColor={HOUSE_ACCENT} seasonKey={seasonKey} look={look} />;
}

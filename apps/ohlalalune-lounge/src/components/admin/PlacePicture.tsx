"use client";

import { PlacePoster } from "@/components/PlacePoster";
import { useSeason } from "@/components/useSeason";
import type { SceneryKey } from "@/sceneries";

/** The staff see every place in the same light. */
export const HOUSE_ACCENT = "#ffb56b";

/** A place, decorated as it will be at that moment, or as it is now. */
export function PlacePicture({ atMilliseconds, sceneryKey }: { sceneryKey: SceneryKey; atMilliseconds?: number | undefined }) {
  const seasonKey = useSeason(atMilliseconds);
  return <PlacePoster sceneryKey={sceneryKey} accentColor={HOUSE_ACCENT} seasonKey={seasonKey} />;
}

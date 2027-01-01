"use client";

import { PlacePoster } from "@/components/common/PlacePoster";
import { useSeason } from "@/components/common/useSeason";
import type { SceneryKey } from "@/stage/sceneries/names";
import { type ThemeKey, USUAL_THEME } from "@/stage/themes/names";
import type { StageLook } from "@/stage/stageLook";

/** The staff see every place in the same light. */
export const HOUSE_ACCENT = "#ffb56b";

interface PlacePictureProps {
  sceneryKey: SceneryKey;
  atMilliseconds?: number | undefined;
  look?: StageLook;
  /** The staff see the usual look, unless they choose another one. */
  themeKey?: ThemeKey;
}

/** A place, decorated as it will be at that moment, or as it is now. */
export function PlacePicture({ atMilliseconds, look, sceneryKey, themeKey = USUAL_THEME }: PlacePictureProps) {
  const seasonKey = useSeason(atMilliseconds);
  return <PlacePoster sceneryKey={sceneryKey} accentColor={HOUSE_ACCENT} seasonKey={seasonKey} themeKey={themeKey} look={look} />;
}

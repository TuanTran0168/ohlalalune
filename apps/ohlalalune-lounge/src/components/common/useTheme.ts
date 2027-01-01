import { useEffect } from "react";

import { director } from "@/api/director";
import { ThemeCalendar } from "@/live/themeCalendar";
import type { HouseLook } from "@/stage/room/houseLook";
import { isKnownTheme, type ThemeKey, USUAL_THEME } from "@/stage/themes/names";

import { seasonCalendar } from "./useSeason";
import { useStore } from "./useStore";

/** One for the whole page, because every room and every picture asks the same. */
const themeCalendar = new ThemeCalendar(director.listThemes);

function themeAt(showId: string | null, atMilliseconds: number): ThemeKey | null {
  if (!themeCalendar.store.read().isSettled) return null;
  const key = themeCalendar.keyAt(showId, atMilliseconds);
  return key !== null && isKnownTheme(key) ? key : USUAL_THEME;
}

/** What the house is drawn with now, and `null` until that is known. Pages outside the rooms all follow it. */
export function useHouseTheme(): ThemeKey | null {
  useEffect(() => themeCalendar.follow(), []);
  useStore(themeCalendar.store);
  return themeAt(null, themeCalendar.serverNow());
}

/** Without a room it is the look of the house. */
export const lookOf = (showId: string | null): HouseLook => ({
  seasonAt: seasonCalendar.keyAt,
  themeAt: (atMilliseconds) => themeAt(showId, atMilliseconds),
});

/** Stays up to date until the returned function is called. */
export function followLook(): () => void {
  const stops = [seasonCalendar.follow(), themeCalendar.follow()];
  return () => {
    for (const stop of stops) stop();
  };
}

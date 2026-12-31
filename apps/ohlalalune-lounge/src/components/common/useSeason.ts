import { useEffect } from "react";

import { director, type Season } from "@/api/director";
import { SeasonCalendar } from "@/live/seasonCalendar";

import { useStore } from "./useStore";

/** One for the whole page, because every room and every picture asks the same. */
export const seasonCalendar = new SeasonCalendar(director.listSeasons);

/** The season at a moment, or now. */
export function useSeason(atMilliseconds?: number): Season["seasonKey"] | null {
  useEffect(() => seasonCalendar.follow(), []);
  useStore(seasonCalendar.store);
  return atMilliseconds === undefined ? seasonCalendar.keyNow() : seasonCalendar.keyAt(atMilliseconds);
}

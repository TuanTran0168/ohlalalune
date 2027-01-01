import type { SeasonKey } from "@/stage/seasons";
import type { ThemeKey } from "@/stage/themes/names";

/** How the staff wants the house to look at a moment of the server's clock. */
export interface HouseLook {
  seasonAt(atMilliseconds: number): SeasonKey | null;
  /** `null` for as long as nobody knows: a room must not change its look in front of a guest who just came in. */
  themeAt(atMilliseconds: number): ThemeKey | null;
}

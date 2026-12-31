import { christmas } from "./christmas";
import { midAutumn } from "./midAutumn";
import type { SeasonArt } from "./season";
import { tet } from "./tet";

const SEASON_MODULES = { christmas, tet, mid_autumn: midAutumn } satisfies Record<string, SeasonArt>;

export type SeasonKey = keyof typeof SEASON_MODULES;

export const findSeason = (key: SeasonKey): SeasonArt => SEASON_MODULES[key];

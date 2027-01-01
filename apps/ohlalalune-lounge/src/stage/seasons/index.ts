import { christmas } from "./christmas";
import { daisies } from "./daisies";
import { halloween } from "./halloween";
import { midAutumn } from "./midAutumn";
import type { SeasonArt } from "./season";
import { summer } from "./summer";
import { tet } from "./tet";
import { valentine } from "./valentine";
import { womensDay } from "./womensDay";

const SEASON_MODULES = {
  christmas,
  tet,
  mid_autumn: midAutumn,
  valentine,
  womens_day: womensDay,
  summer,
  halloween,
  daisies,
} satisfies Record<string, SeasonArt>;

export type SeasonKey = keyof typeof SEASON_MODULES;

export const findSeason = (key: SeasonKey): SeasonArt => SEASON_MODULES[key];

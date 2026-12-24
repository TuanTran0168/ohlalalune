import { SCENERIES, type StageCue } from "@ohlalalune/contracts";

import { jazzCellar } from "./jazzCellar";
import { lanternPorch } from "./lanternPorch";
import { moonlitWharf } from "./moonlitWharf";
import { pineHill } from "./pineHill";
import { rainyRooftop } from "./rainyRooftop";
import type { Scenery } from "./scenery";
import { velvetRoom } from "./velvetRoom";

export type SceneryKey = StageCue["sceneryKey"];

/** Adding a scenery to the contracts without drawing it does not compile. */
const SCENERY_MODULES: Record<SceneryKey, Scenery> = {
  velvet_room: velvetRoom,
  moonlit_wharf: moonlitWharf,
  pine_hill: pineHill,
  rainy_rooftop: rainyRooftop,
  lantern_porch: lanternPorch,
  jazz_cellar: jazzCellar,
};

export const SCENERY_KEYS = Object.keys(SCENERY_MODULES) as SceneryKey[];

export const findScenery = (key: SceneryKey): Scenery => SCENERY_MODULES[key];

export const isOutdoor = (key: SceneryKey): boolean => SCENERIES.some((scenery) => scenery.key === key && scenery.isOutdoor);

export const nameOfScenery = (key: string): string => SCENERIES.find((scenery) => scenery.key === key)?.name ?? "";

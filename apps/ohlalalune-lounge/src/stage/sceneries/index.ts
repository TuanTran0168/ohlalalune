import { type Scene, SCENERIES, type StageCue } from "@ohlalalune/contracts";

import type { LineUpKey } from "@/stage/performers/band/lineUps";

import { beachEvening } from "./beachEvening";
import { cloudGarden } from "./cloudGarden";
import { goldenHall } from "./goldenHall";
import { jazzCellar } from "./jazzCellar";
import { lanternPorch } from "./lanternPorch";
import { moonlitWharf } from "./moonlitWharf";
import { moonRingRooftop } from "./moonRingRooftop";
import { neonClub } from "./neonClub";
import { pineHill } from "./pineHill";
import { rainyRooftop } from "./rainyRooftop";
import type { Scenery } from "./scenery";
import { sunsetTerrace } from "./sunsetTerrace";
import { valleyDome } from "./valleyDome";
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
  sunset_terrace: sunsetTerrace,
  cloud_garden: cloudGarden,
  moon_ring_rooftop: moonRingRooftop,
  neon_club: neonClub,
  golden_hall: goldenHall,
  valley_dome: valleyDome,
  beach_evening: beachEvening,
};

export const SCENERY_KEYS = Object.keys(SCENERY_MODULES) as SceneryKey[];

export const findScenery = (key: SceneryKey): Scenery => SCENERY_MODULES[key];

/** Who plays there: the band that was chosen, or the one that fits the place. */
export const lineUpOf = (key: SceneryKey, scene: Scene | undefined): LineUpKey => scene?.bandKey ?? findScenery(key).lineUp;

export const isOutdoor = (key: SceneryKey): boolean => SCENERIES.some((scenery) => scenery.key === key && scenery.isOutdoor);

export const nameOfScenery = (key: string): string => SCENERIES.find((scenery) => scenery.key === key)?.name ?? "";

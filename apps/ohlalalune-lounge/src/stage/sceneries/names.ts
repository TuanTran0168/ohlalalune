import { SCENERIES, type StageCue } from "@ohlalalune/contracts";

/** What pages need to know about a place. Drawing it is heavy, and stays with the stage. */
export type SceneryKey = StageCue["sceneryKey"];

export const SCENERY_KEYS = SCENERIES.map((scenery) => scenery.key as SceneryKey);

export const isOutdoor = (key: SceneryKey): boolean => SCENERIES.some((scenery) => scenery.key === key && scenery.isOutdoor);

export const nameOfScenery = (key: string): string => SCENERIES.find((scenery) => scenery.key === key)?.name ?? "";

import { type Scene, STAGE_LOOKS } from "@ohlalalune/contracts";

import { isOutdoor, type SceneryKey } from "@/stage/sceneries/names";

/** What a person decided about the stage. The house chooses what is missing. */
export interface StageLook {
  bandKey?: NonNullable<Scene["bandKey"]>;
  costumeKey?: Scene["costumeKey"];
  weatherKind?: Scene["weather"]["kind"];
  flowerKey?: Scene["flowerKey"];
}

/** The Director decides how strong it is; a picture shows the middle. */
const PICTURED_INTENSITY = 0.5;

/** Whether a kind of weather can be seen in a place. */
export const isWeatherIn = (kind: string, sceneryKey: SceneryKey): boolean =>
  STAGE_LOOKS.weathers.some(({ key, needsSky }) => key === kind && (!needsSky || isOutdoor(sceneryKey)));

/** A picture of what the Director will make of a look. */
export function picture(look: StageLook, scene: Scene, sceneryKey: SceneryKey): Scene {
  const { weatherKind, ...worn } = look;
  const weather = weatherKind && isWeatherIn(weatherKind, sceneryKey) && { kind: weatherKind, intensity: PICTURED_INTENSITY };
  return { ...scene, ...worn, ...(weather && { weather }) };
}

/** What guests can see of a scene apart from the place itself. */
export const isDressedAlike = (one: Scene, other: Scene): boolean =>
  one.crowdSeed === other.crowdSeed &&
  one.bandKey === other.bandKey &&
  one.costumeKey === other.costumeKey &&
  one.flowerKey === other.flowerKey &&
  one.weather.kind === other.weather.kind;

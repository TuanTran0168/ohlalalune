import type { Scene } from "@ohlalalune/contracts";

import { createRandom } from "@/stage/drawing/random";
import { findScenery } from "@/stage/sceneries";
import type { SceneryKey } from "@/stage/sceneries/names";

import { paintFront } from "./doorway";
import { layOut } from "./layout";

/** The details of the evening are not known yet, so the picture stays plain. */
const PLAIN_SCENE: Omit<Scene, "accentColor"> = {
  weather: { kind: "clear", intensity: 0 },
  moon: { phase: 0.5, altitude: 0.7 },
  costumeKey: "ivory_ao_dai",
  flowerKey: "white_lotus",
  ambienceKey: "murmuring_guests",
  crowdSeed: 7,
};
const PIXEL_RATIO = 2;

/** The way into a place, drawn by the same code as the real one. */
export function paintEntrance(canvas: HTMLCanvasElement, sceneryKey: SceneryKey, accentColor: string): void {
  const paint = canvas.getContext("2d");
  if (!paint) return;
  const scenery = findScenery(sceneryKey);
  const width = canvas.clientWidth;
  // Drawn taller than the frame, because the ground below the door is left out.
  const height = canvas.clientHeight / scenery.entrance.ground;
  canvas.width = width * PIXEL_RATIO;
  canvas.height = canvas.clientHeight * PIXEL_RATIO;
  paint.scale(PIXEL_RATIO, PIXEL_RATIO);
  const scene: Scene = { ...PLAIN_SCENE, accentColor };
  const front = { paint, layout: layOut(width, height), scene, random: createRandom(scene.crowdSeed) };
  paintFront(front, scenery, PIXEL_RATIO);
}

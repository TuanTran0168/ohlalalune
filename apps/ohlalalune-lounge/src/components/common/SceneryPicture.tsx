"use client";

import type { Scene } from "@ohlalalune/contracts";
import { useEffect, useRef } from "react";

import { createRandom } from "@/stage/drawing/random";
import { paintFront } from "@/stage/room/doorway";
import { layOut } from "@/stage/room/layout";
import { findScenery, type SceneryKey } from "@/stage/sceneries";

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

/** The entrance of a place, drawn by the same code as the real one. */
export function SceneryPicture({ accentColor, sceneryKey }: { sceneryKey: SceneryKey; accentColor: string }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const element = canvas.current;
    const paint = element?.getContext("2d");
    if (!element || !paint) return;
    const scenery = findScenery(sceneryKey);
    const width = element.clientWidth;
    // Drawn taller than the frame, because the ground below the door is left out.
    const height = element.clientHeight / scenery.entrance.ground;
    element.width = width * PIXEL_RATIO;
    element.height = element.clientHeight * PIXEL_RATIO;
    paint.scale(PIXEL_RATIO, PIXEL_RATIO);
    const scene: Scene = { ...PLAIN_SCENE, accentColor };
    const front = { paint, layout: layOut(width, height), scene, random: createRandom(scene.crowdSeed) };
    paintFront(front, scenery, PIXEL_RATIO);
  }, [accentColor, sceneryKey]);
  return <canvas className="sceneryPicture" ref={canvas} aria-hidden="true" />;
}

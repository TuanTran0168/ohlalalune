import type { Color } from "@/stage/drawing/color";

import { CAST } from "./cast";
import { COSTUMES } from "./costumes";
import type { SingerKey } from "./singerKey";
import { postureOf } from "./singerParts";
import { AT_THE_SIDE } from "./singingGestures";

const LAMP: Color = [255, 190, 130];
/** From the top of the hair to below the hands, in singer sizes. */
const SHOWN_HEIGHT = 0.62;
const HEAD_ROOM = 1.08;
const MAXIMUM_PIXEL_RATIO = 2;
const CLOTHES = COSTUMES.midnight_gown;

/** Somebody of the cast, standing still and dressed for the evening. */
export function paintSingerPortrait(canvas: HTMLCanvasElement, singerKey: SingerKey): void {
  const paint = canvas.getContext("2d");
  if (!paint || !canvas.clientWidth) return;
  const pixelRatio = Math.min(devicePixelRatio || 1, MAXIMUM_PIXEL_RATIO);
  canvas.width = canvas.clientWidth * pixelRatio;
  canvas.height = canvas.clientHeight * pixelRatio;
  const size = canvas.height / SHOWN_HEIGHT;
  const character = CAST[singerKey];
  const posture = postureOf(
    {
      isMotionReduced: true,
      seconds: 0,
      mood: { beat: 0, energy: 0.3, groove: 0, light: LAMP, walk: 1 },
      scene: { flowerKey: "red_rose" },
    },
    AT_THE_SIDE,
    character,
  );
  paint.translate(canvas.width / 2, size * HEAD_ROOM);
  paint.scale(size * character.height * character.breadth, size * character.height);
  character.draw(paint, posture, CLOTHES);
}

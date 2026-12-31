import type { CueSegment } from "@ohlalalune/contracts";

import type { Paint } from "@/stage/drawing/brush";
import type { Frame } from "@/stage/room/frame";

import { type Costume, COSTUMES } from "./costumes";
import { drawMan } from "./man";
import { type Posture, postureOf } from "./singerParts";
import { drawWoman } from "./woman";

export type SingerKey = NonNullable<CueSegment["singerKey"]>;

/** Shows from before the house had two singers do not name one. */
export const singerOf = (segment: CueSegment): SingerKey => segment.singerKey ?? "woman";

type DrawSinger = (paint: Paint, posture: Posture, costume: Costume) => void;

const SINGERS: Record<SingerKey, DrawSinger> = { woman: drawWoman, man: drawMan };

/** A fictional singer, one unit tall, standing on the point (x, y). */
export function drawSinger(frame: Frame, x: number, y: number, size: number): void {
  const { paint } = frame.brush;
  paint.save();
  paint.translate(x, y);
  paint.scale(size, size);
  paint.globalAlpha = frame.mood.singer;
  SINGERS[frame.mood.singerKey](paint, postureOf(frame), COSTUMES[frame.scene.costumeKey]);
  paint.restore();
}

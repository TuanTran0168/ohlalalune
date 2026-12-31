import type { CueSegment } from "@ohlalalune/contracts";

import type { Paint } from "@/stage/drawing/brush";
import { approach } from "@/stage/drawing/numbers";
import type { Frame } from "@/stage/room/frame";

import { type Costume, COSTUMES } from "./costumes";
import { drawMan } from "./man";
import { type Posture, postureOf } from "./singerParts";
import { armBetween, AT_THE_SIDE, gestureAt } from "./singingGestures";
import { drawWoman } from "./woman";

export type SingerKey = NonNullable<CueSegment["singerKey"]>;

/** Shows from before the house had two singers do not name one. */
export const singerOf = (segment: CueSegment): SingerKey => segment.singerKey ?? "woman";

type DrawSinger = (paint: Paint, posture: Posture, costume: Costume) => void;

const SINGERS: Record<SingerKey, DrawSinger> = { woman: drawWoman, man: drawMan };

/** An arm that follows a slow song needs about a second to get there. */
const ARM_SPEED = 2.6;

/** A fictional singer, one unit tall. */
export class Singer {
  private freeArm = AT_THE_SIDE;

  /** Standing on the point (x, y). */
  draw(frame: Frame, x: number, y: number, size: number, deltaSeconds: number): void {
    const { brush, isMotionReduced, mood, scene } = frame;
    const target = isMotionReduced ? AT_THE_SIDE : armBetween(AT_THE_SIDE, gestureAt(mood.beat), mood.groove);
    // The arm keeps its own place, so that no change of song or gesture makes it jump.
    this.freeArm = armBetween(this.freeArm, target, approach(0, 1, ARM_SPEED, deltaSeconds));
    const posture = postureOf(frame, this.freeArm);
    const { paint } = brush;
    paint.save();
    paint.translate(x, y);
    // The feet stay where they are: the knees give a little, and the body leans.
    paint.rotate(posture.lean);
    paint.scale(size, size * (1 - posture.dip));
    paint.globalAlpha = mood.singer;
    SINGERS[mood.singerKey](paint, posture, COSTUMES[scene.costumeKey]);
    paint.restore();
  }
}

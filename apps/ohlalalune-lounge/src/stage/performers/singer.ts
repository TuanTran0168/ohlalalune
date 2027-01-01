import type { CueSegment } from "@ohlalalune/contracts";

import { approach } from "@/stage/drawing/numbers";
import type { Frame } from "@/stage/room/frame";

import { CAST, type SingerKey } from "./cast";
import { COSTUMES } from "./costumes";
import { postureOf } from "./singerParts";
import { armBetween, AT_THE_SIDE, gestureAt } from "./singingGestures";

/** Shows from before the house had two singers do not name one. */
export const singerOf = (segment: CueSegment): SingerKey => segment.singerKey ?? "woman";

/** An arm that follows a slow song needs about a second to get there. */
const ARM_SPEED = 2.6;

/** Whoever is on stage, one unit tall. */
export class Singer {
  private freeArm = AT_THE_SIDE;

  /** Standing on the point (x, y). */
  draw(frame: Frame, x: number, y: number, size: number, deltaSeconds: number): void {
    const { brush, isMotionReduced, mood, scene } = frame;
    const target = isMotionReduced ? AT_THE_SIDE : armBetween(AT_THE_SIDE, gestureAt(mood.beat), mood.groove);
    // The arm keeps its own place, so that no change of song or gesture makes it jump.
    this.freeArm = armBetween(this.freeArm, target, approach(0, 1, ARM_SPEED, deltaSeconds));
    const character = CAST[mood.singerKey];
    const posture = postureOf(frame, this.freeArm, character);
    const { paint } = brush;
    paint.save();
    paint.translate(x, y);
    // The feet stay where they are: the knees give a little, and the body leans.
    paint.rotate(posture.lean);
    const height = size * character.height;
    paint.scale(height * character.breadth, height * (1 - posture.dip));
    paint.globalAlpha = mood.singer;
    character.draw(paint, posture, COSTUMES[scene.costumeKey]);
    paint.restore();
  }
}

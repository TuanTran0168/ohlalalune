import { approach, clamp } from "@/stage/drawing/numbers";
import type { Frame } from "@/stage/room/frame";

import { CAST } from "./cast";
import { COSTUMES } from "./costumes";
import { postureOf } from "./singerParts";
import { armBetween, AT_THE_SIDE, gestureAt } from "./singingGestures";
import { Spotlight } from "./spotlight";

/** An arm that follows a slow song needs about a second to get there. */
const ARM_SPEED = 4.6;

/** What the picture of a singer may take up, in singer sizes: a train and a raised hand included. */
const REACH = 0.42;
const HEAD_ROOM = 1.14;
const BELOW_FEET = 0.03;
/** The room is never so dark that the edge of the singer is lost. */
const LEAST_LIGHT = 0.35;
const RIM_SIZE = 0.006;

/** Whoever is on stage, one unit tall. */
export class Singer {
  private readonly spotlight = new Spotlight();
  private freeArm = AT_THE_SIDE;
  /** Goes ahead of the arm, so that the arm starts as gently as it arrives. */
  private leading = AT_THE_SIDE;

  /** Standing on the point (x, y). */
  draw(frame: Frame, x: number, y: number, size: number, deltaSeconds: number): void {
    const { brush, isMotionReduced, mood, scene, theme } = frame;
    const character = CAST[mood.singerKey];
    const target = isMotionReduced ? AT_THE_SIDE : armBetween(AT_THE_SIDE, gestureAt(mood.beat, character.manner), mood.groove);
    // The arm keeps its own place, so that no change of song or gesture makes it jump.
    const part = approach(0, 1, ARM_SPEED, deltaSeconds);
    this.leading = armBetween(this.leading, target, part);
    this.freeArm = armBetween(this.freeArm, this.leading, part);
    const posture = postureOf(frame, this.freeArm, character);
    const { paint } = brush;
    const height = size * character.height;
    const box = {
      x: x - size * REACH,
      y: y - size * HEAD_ROOM,
      width: size * REACH * 2,
      height: size * (HEAD_ROOM + BELOW_FEET),
    };
    const lamp = {
      color: mood.light,
      strength: clamp(LEAST_LIGHT + mood.spot, 0, 1),
      rim: size * RIM_SIZE,
      floor: size * HEAD_ROOM,
    };
    paint.save();
    paint.globalAlpha = mood.singer;
    this.spotlight.light(paint, box, lamp, theme.singer, (people) => {
      people.translate(x, y);
      // The feet stay where they are: the knees give a little, and the body leans.
      people.rotate(posture.lean);
      people.scale(height * character.breadth, height * (1 - posture.dip));
      character.draw(people, posture, theme.dress(COSTUMES[mood.costumeKey ?? scene.costumeKey]));
    });
    paint.restore();
  }
}

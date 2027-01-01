import type { Color } from "@/stage/drawing/color";
import { FULL_TURN, type Point } from "@/stage/drawing/numbers";

import { drawDeepStrings } from "./deepStrings";
import { rod } from "./gear";
import { drawArm, drawHand, drawLap, drawLeg, drawPerson } from "./musician";
import type { Body, Musician, Playing } from "./playing";

const BODY: Body = { hips: [-0.03, -0.3], shoulders: [-0.03, -0.645], half: 0.092, facing: 1 };
const VARNISH: Color = [196, 92, 36];
/** A cello is a double bass for somebody who sits. */
const CELLO = { at: [0.0, 0], turn: 0.075, size: 0.74 } as const;
/** Where the bow crosses the strings, and how far it goes to both sides. */
const CROSSING: Point = [0.02, -0.262];
const BOW = { length: 0.33, travel: 0.085, tilt: -0.07 } as const;
/** One bow lasts four beats: a cello sings slowly. */
const BEATS_IN_BOW = 4;

/** Sits with a cello between the knees, and draws long bows. */
export function drawCellist(playing: Playing, musician: Musician): void {
  const { beat, colors, groove, nod, paint } = playing;
  for (const side of [-1, 1]) {
    rod(
      paint,
      [
        [BODY.hips[0] + side * 0.05, -0.27],
        [BODY.hips[0] + side * 0.085, -0.01],
      ],
      0.014,
      colors.darkWood,
    );
  }
  drawPerson(playing, BODY, musician);
  drawLap(playing, BODY);
  for (const side of [-1, 1] as const) {
    drawLeg(
      playing,
      [
        [BODY.hips[0] + side * 0.045, -0.3],
        [BODY.hips[0] + side * 0.16, -0.29],
        [BODY.hips[0] + side * 0.15, -0.026],
      ],
      side,
    );
  }
  paint.save();
  paint.translate(...CELLO.at);
  paint.rotate(CELLO.turn + nod * 0.3);
  paint.scale(CELLO.size, CELLO.size);
  drawDeepStrings(playing, VARNISH);
  paint.restore();
  // A finger that rolls on the string is what makes the tone swing.
  const rolling = Math.sin(beat * FULL_TURN * 2) * 0.003 * groove;
  drawHand(playing, musician, drawArm(playing, BODY, musician, 1, [0.06, -0.57 + rolling]));

  const drawn = Math.sin((beat / BEATS_IN_BOW) * FULL_TURN) * BOW.travel * groove;
  const on = (distance: number): Point => [CROSSING[0] + distance, CROSSING[1] + distance * BOW.tilt];
  const [frog, tip] = [on(drawn - BOW.length * 0.55), on(drawn + BOW.length * 0.45)];
  rod(paint, [frog, tip], 0.0026, colors.ivory);
  rod(
    paint,
    [
      [frog[0], frog[1] + 0.011],
      [tip[0], tip[1] + 0.006],
    ],
    0.0052,
    colors.wood,
  );
  drawArm(playing, BODY, musician, -1, [frog[0] - 0.006, frog[1] - 0.006], { elbow: "out" });
}

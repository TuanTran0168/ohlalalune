import type { Color } from "@/stage/drawing/color";
import { FULL_TURN } from "@/stage/drawing/numbers";

import { cymbal, lacquer, tripod } from "./gear";
import { drawArm, drawLap, drawLeg, drawPerson } from "./musician";
import { CAJONIST } from "./people";
import type { Body, Playing } from "./playing";
import { strokeAt } from "./strokes";

const BIRCH: Color = [198, 124, 66];
const BODY: Body = { hips: [0, -0.3], shoulders: [0, -0.625], half: 0.096, facing: 0 };

/** Sits on the drum itself, a wooden box, with a cymbal at hand. */
export function drawCajonist(playing: Playing): void {
  const { beat, colors, groove, paint } = playing;
  const splash = strokeAt(beat, 4) * groove;
  tripod(paint, colors, 0.25, -0.47, 0.05);
  cymbal(paint, colors, 0.25, -0.47, 0.095, 0.12 - splash * 0.1);
  drawPerson(playing, BODY, CAJONIST);
  paint.fillStyle = lacquer(paint, colors, BIRCH, -0.12, 0.13);
  paint.beginPath();
  paint.roundRect(-0.105, -0.285, 0.21, 0.275, 0.01);
  paint.fill();
  paint.strokeStyle = colors.darkWood;
  paint.lineWidth = 0.007;
  paint.stroke();
  // The plate that is struck, with its screws.
  paint.lineWidth = 0.002;
  paint.strokeRect(-0.092, -0.272, 0.184, 0.25);
  paint.fillStyle = colors.brassShade;
  paint.beginPath();
  for (const x of [-0.082, 0, 0.082]) {
    for (const y of [-0.262, -0.032]) {
      paint.moveTo(x + 0.0035, y);
      paint.arc(x, y, 0.0035, 0, FULL_TURN);
    }
  }
  paint.fill();
  drawLap(playing, BODY);
  for (const side of [-1, 1] as const) {
    drawLeg(
      playing,
      [
        [side * 0.045, -0.3],
        [side * 0.155, -0.28],
        [side * 0.145, -0.026],
      ],
      side,
    );
    const tap = strokeAt(beat, 1, side > 0 ? 0 : 0.5) * 0.04 * groove;
    drawArm(playing, BODY, CAJONIST, side, [side * 0.05, -0.325 + tap]);
  }
}

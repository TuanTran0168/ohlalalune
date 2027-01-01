import { oval } from "./gear";
import { drawArm, drawLap, drawLeg, drawPerson } from "./musician";
import { CAJONIST } from "./people";
import type { Body, Playing } from "./playing";
import { strokeAt } from "./strokes";

const BODY: Body = { hips: [0, -0.3], shoulders: [0, -0.625], half: 0.096, facing: 0 };

/** Sits on the drum itself: a wooden box. */
export function drawCajonist(playing: Playing): void {
  const { beat, colors, groove, paint } = playing;
  drawPerson(playing, BODY, CAJONIST);
  paint.fillStyle = colors.wood;
  paint.strokeStyle = colors.edge;
  paint.lineWidth = 0.007;
  paint.beginPath();
  paint.roundRect(-0.105, -0.285, 0.21, 0.275, 0.012);
  paint.fill();
  paint.stroke();
  oval(paint, 0, -0.12, 0.03, 0.03, colors.black);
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

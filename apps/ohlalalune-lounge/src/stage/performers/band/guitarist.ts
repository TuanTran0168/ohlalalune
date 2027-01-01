import { oval, rod } from "./gear";
import { drawArm, drawHand, drawLap, drawLeg, drawPerson } from "./musician";
import { GUITARIST } from "./people";
import type { Body, Playing } from "./playing";
import { strokeAt } from "./strokes";

/** How far the hand goes over the strings. */
const STRUM = 0.055;
const BODY: Body = { hips: [0.015, -0.31], shoulders: [0.02, -0.65], half: 0.1, facing: -1 };

/** Sits on a high stool with an acoustic guitar. */
export function drawGuitarist(playing: Playing): void {
  const { beat, colors, groove, nod, paint } = playing;
  paint.fillStyle = colors.wood;
  paint.beginPath();
  paint.roundRect(-0.08, -0.3, 0.19, 0.03, 0.012);
  paint.fill();
  rod(
    paint,
    [
      [-0.05, -0.28],
      [-0.085, -0.01],
    ],
    0.016,
    colors.darkWood,
  );
  rod(
    paint,
    [
      [0.08, -0.28],
      [0.115, -0.01],
    ],
    0.016,
    colors.darkWood,
  );
  rod(
    paint,
    [
      [-0.07, -0.12],
      [0.1, -0.12],
    ],
    0.012,
    colors.darkWood,
  );
  drawLeg(
    playing,
    [
      [0.05, -0.31],
      [0.1, -0.225],
      [0.045, -0.13],
    ],
    -1,
  );
  drawPerson(playing, BODY, GUITARIST);
  drawLap(playing, BODY);
  drawLeg(
    playing,
    [
      [-0.02, -0.315],
      [-0.145, -0.31],
      [-0.14, -0.026],
    ],
    -1,
  );
  const fretting = drawArm(playing, BODY, GUITARIST, -1, [-0.215, -0.432 + nod]);
  paint.save();
  paint.translate(0.01, -0.39);
  paint.rotate(0.2 + nod);
  paint.fillStyle = colors.wood;
  paint.strokeStyle = colors.edge;
  paint.lineWidth = 0.007;
  paint.beginPath();
  paint.moveTo(0.15, 0);
  paint.bezierCurveTo(0.15, -0.1, 0.03, -0.11, 0.005, -0.058);
  paint.bezierCurveTo(-0.03, -0.08, -0.1, -0.07, -0.1, 0);
  paint.bezierCurveTo(-0.1, 0.07, -0.03, 0.08, 0.005, 0.058);
  paint.bezierCurveTo(0.03, 0.11, 0.15, 0.1, 0.15, 0);
  paint.fill();
  paint.stroke();
  oval(paint, -0.022, 0, 0.027, 0.027, colors.black);
  paint.fillStyle = colors.darkWood;
  paint.fillRect(-0.36, -0.013, 0.33, 0.026);
  paint.fillRect(-0.41, -0.021, 0.055, 0.042);
  paint.fillRect(0.07, -0.028, 0.013, 0.056);
  paint.strokeStyle = colors.chrome;
  paint.lineWidth = 0.0025;
  paint.beginPath();
  for (const string of [-0.007, 0, 0.007]) {
    paint.moveTo(-0.36, string);
    paint.lineTo(0.076, string);
  }
  paint.stroke();
  paint.restore();
  // The fingers close around the neck.
  drawHand(playing, GUITARIST, fretting);
  drawArm(playing, BODY, GUITARIST, 1, [0.032, -0.425 + strokeAt(beat, 0.5) * STRUM * groove]);
}

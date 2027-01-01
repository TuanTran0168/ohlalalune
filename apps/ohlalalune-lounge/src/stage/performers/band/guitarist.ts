import { type Color, css, mix, WHITE } from "@/stage/drawing/color";
import { FULL_TURN } from "@/stage/drawing/numbers";

import { fretboard, oval, rod, strings } from "./gear";
import { clothOf } from "./light";
import { drawArm, drawHand, drawLap, drawLeg, drawPerson } from "./musician";
import { GUITARIST } from "./people";
import { type Body, mirrored, type Playing } from "./playing";
import { strokeAt } from "./strokes";

/** How far the hand goes over the strings. */
const STRUM = 0.055;
const SPRUCE: Color = [222, 158, 88];
const BODY: Body = { hips: [0.015, -0.31], shoulders: [0.02, -0.65], half: 0.1, facing: 1 };

/** Sits on a high stool with an acoustic guitar. */
export const drawGuitarist = mirrored((playing: Playing): void => {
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
  drawGuitar(playing);
  paint.restore();
  // The fingers close around the neck.
  drawHand(playing, GUITARIST, fretting);
  drawArm(playing, BODY, GUITARIST, 1, [0.032, -0.425 + strokeAt(beat, 0.5) * STRUM * groove]);
});

/** Spruce in front, with a rosette around the sound hole. */
function drawGuitar({ colors, paint }: Playing): void {
  const { bright, shade } = clothOf(colors, SPRUCE);
  fretboard(paint, colors, 0, -0.33, 0.0125, colors.darkWood);
  paint.fillStyle = colors.darkWood;
  paint.beginPath();
  paint.roundRect(-0.4, -0.02, 0.074, 0.04, 0.006);
  paint.fill();
  paint.fillStyle = colors.chrome;
  paint.beginPath();
  for (const x of [-0.386, -0.366, -0.346]) {
    for (const y of [-0.024, 0.024]) {
      paint.moveTo(x + 0.004, y);
      paint.arc(x, y, 0.004, 0, FULL_TURN);
    }
  }
  paint.fill();
  const top = paint.createRadialGradient(0.02, -0.03, 0.01, 0.04, 0, 0.14);
  top.addColorStop(0, css(mix(bright, WHITE, 0.2 * colors.brightness)));
  top.addColorStop(0.55, css(bright));
  top.addColorStop(1, css(mix(shade, bright, 0.35)));
  paint.fillStyle = top;
  paint.strokeStyle = colors.darkWood;
  paint.lineWidth = 0.007;
  paint.beginPath();
  paint.moveTo(0.16, 0);
  paint.bezierCurveTo(0.16, -0.106, 0.034, -0.116, 0.006, -0.06);
  paint.bezierCurveTo(-0.03, -0.088, -0.104, -0.078, -0.104, 0);
  paint.bezierCurveTo(-0.104, 0.078, -0.03, 0.088, 0.006, 0.06);
  paint.bezierCurveTo(0.034, 0.116, 0.16, 0.106, 0.16, 0);
  paint.stroke();
  paint.fill();
  paint.fillStyle = colors.darkWood;
  paint.fillRect(-0.1, -0.0125, 0.066, 0.025);
  oval(paint, -0.018, 0, 0.0325, 0.0325, colors.brassShade);
  oval(paint, -0.018, 0, 0.027, 0.027, colors.black);
  paint.fillStyle = colors.black;
  paint.beginPath();
  paint.moveTo(0.012, 0.02);
  paint.bezierCurveTo(0.03, 0.03, 0.05, 0.05, 0.036, 0.062);
  paint.bezierCurveTo(0.01, 0.07, -0.01, 0.05, -0.008, 0.033);
  paint.closePath();
  paint.fill();
  paint.fillStyle = colors.darkWood;
  paint.beginPath();
  paint.roundRect(0.078, -0.033, 0.015, 0.066, 0.005);
  paint.fill();
  strings(paint, colors, -0.33, 0.084, 6, 0.0105);
}

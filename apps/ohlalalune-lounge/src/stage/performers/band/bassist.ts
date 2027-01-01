import { type Color, css, mix, WHITE } from "@/stage/drawing/color";

import { oval } from "./gear";
import { clothOf } from "./light";
import { drawArm, drawPerson, drawStandingLegs } from "./musician";
import { BASSIST } from "./people";
import { type Body, mirrored, type Playing } from "./playing";
import { strokeAt } from "./strokes";

const VARNISH: Color = [170, 74, 32];
/** On which side each peg is, and how high. */
const PEGS = [
  [-1, -0.965],
  [1, -0.955],
  [-1, -0.94],
  [1, -0.93],
] as const;
const BODY: Body = { hips: [0.115, -0.4], shoulders: [0.105, -0.75], half: 0.102, facing: 1 };

/** A double bass, plucked. */
export const drawBassist = mirrored((playing: Playing): void => {
  const { beat, colors, groove, nod, paint } = playing;
  drawStandingLegs(playing, BODY.hips);
  drawPerson(playing, BODY, BASSIST);

  paint.save();
  paint.rotate(-0.07);
  const { bright, shade } = clothOf(colors, VARNISH);
  const shine = paint.createLinearGradient(-0.16, 0, 0.16, 0);
  shine.addColorStop(0, css(mix(shade, bright, 0.3)));
  shine.addColorStop(0.28, css(bright));
  shine.addColorStop(0.36, css(mix(bright, WHITE, 0.3 * colors.brightness)));
  shine.addColorStop(0.5, css(bright));
  shine.addColorStop(1, css(shade));
  paint.fillStyle = shine;
  paint.strokeStyle = colors.edge;
  paint.lineWidth = 0.008;
  paint.beginPath();
  paint.moveTo(0, -0.6);
  paint.bezierCurveTo(-0.13, -0.58, -0.12, -0.46, -0.08, -0.41);
  paint.bezierCurveTo(-0.07, -0.36, -0.165, -0.33, -0.16, -0.2);
  paint.bezierCurveTo(-0.15, -0.05, 0.15, -0.05, 0.16, -0.2);
  paint.bezierCurveTo(0.165, -0.33, 0.07, -0.36, 0.08, -0.41);
  paint.bezierCurveTo(0.12, -0.46, 0.13, -0.58, 0, -0.6);
  paint.fill();
  paint.stroke();
  // Two sound holes, the bridge, the neck and its scroll.
  paint.strokeStyle = colors.black;
  paint.lineWidth = 0.008;
  paint.beginPath();
  for (const side of [-1, 1]) {
    paint.moveTo(side * 0.066, -0.33);
    paint.bezierCurveTo(side * 0.04, -0.3, side * 0.1, -0.26, side * 0.074, -0.225);
  }
  paint.stroke();
  paint.fillStyle = colors.black;
  paint.fillRect(-0.016, -0.97, 0.032, 0.62);
  paint.beginPath();
  paint.moveTo(-0.018, -0.19);
  paint.lineTo(0.018, -0.19);
  paint.lineTo(0.009, -0.09);
  paint.lineTo(-0.009, -0.09);
  paint.closePath();
  paint.fill();
  paint.fillStyle = colors.ivory;
  paint.fillRect(-0.032, -0.287, 0.064, 0.013);
  paint.fillStyle = colors.black;
  // The scroll, and the pegs of four strings.
  paint.lineWidth = 0.0075;
  paint.strokeStyle = colors.brassShade;
  paint.beginPath();
  for (const [side, y] of PEGS) {
    paint.moveTo(0, y);
    paint.lineTo(side * 0.042, y - 0.004);
  }
  paint.stroke();
  paint.fillStyle = colors.darkWood;
  paint.beginPath();
  paint.roundRect(-0.015, -1.0, 0.03, 0.08, 0.012);
  paint.fill();
  oval(paint, 0.006, -0.998, 0.023, 0.022, colors.darkWood);
  oval(paint, 0.008, -0.998, 0.009, 0.0085, css(shade));
  paint.fillStyle = colors.black;
  paint.fillRect(-0.006, -0.08, 0.012, 0.09);
  paint.strokeStyle = colors.chrome;
  paint.lineWidth = 0.003;
  paint.beginPath();
  for (const string of [-0.009, -0.003, 0.003, 0.009]) {
    paint.moveTo(string, -0.95);
    paint.lineTo(string * 1.8, -0.19);
  }
  paint.stroke();
  paint.restore();

  drawArm(playing, BODY, BASSIST, -1, [-0.03, -0.775 + nod]);
  drawArm(playing, BODY, BASSIST, 1, [0.04 + strokeAt(beat, 1) * 0.02 * groove, -0.465]);
});

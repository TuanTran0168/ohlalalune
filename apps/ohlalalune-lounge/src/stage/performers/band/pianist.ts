import { drawArm, drawLap, drawLeg, drawPerson } from "./musician";
import { PIANIST } from "./people";
import type { Body, Playing } from "./playing";
import { liftAt } from "./strokes";

const KEYS = { from: -0.2, to: -0.075, y: -0.372 };
const KEY_COUNT = 9;
const BODY: Body = { hips: [-0.335, -0.205], shoulders: [-0.315, -0.53], half: 0.086, facing: 1 };

/** A grand piano with its lid open, and somebody in a tailcoat. */
export function drawPianist(playing: Playing): void {
  const { beat, colors, groove, paint } = playing;
  // The lid, with the strings glowing under it.
  paint.fillStyle = colors.black;
  paint.strokeStyle = colors.edge;
  paint.lineWidth = 0.008;
  paint.beginPath();
  paint.moveTo(-0.05, -0.42);
  paint.lineTo(0.4, -0.78);
  paint.quadraticCurveTo(0.58, -0.66, 0.53, -0.42);
  paint.closePath();
  paint.fill();
  paint.stroke();
  paint.strokeStyle = colors.brassShade;
  paint.lineWidth = 0.004;
  paint.beginPath();
  for (let string = 0; string < 5; string += 1) {
    paint.moveTo(0.06 + string * 0.075, -0.43);
    paint.lineTo(0.13 + string * 0.075, -0.47 - string * 0.022);
  }
  paint.stroke();
  // The case, curved at its tail, on three legs.
  paint.fillStyle = colors.black;
  for (const x of [-0.05, 0.24, 0.48]) {
    paint.beginPath();
    paint.moveTo(x - 0.022, -0.31);
    paint.lineTo(x + 0.022, -0.31);
    paint.lineTo(x + 0.01, -0.02);
    paint.lineTo(x - 0.01, -0.02);
    paint.closePath();
    paint.fill();
    paint.beginPath();
    paint.arc(x, -0.014, 0.013, 0, Math.PI * 2);
    paint.fill();
  }
  paint.beginPath();
  paint.moveTo(-0.1, -0.44);
  paint.lineTo(0.5, -0.44);
  paint.quadraticCurveTo(0.57, -0.44, 0.56, -0.37);
  paint.quadraticCurveTo(0.54, -0.3, 0.46, -0.3);
  paint.lineTo(-0.1, -0.3);
  paint.closePath();
  paint.fill();
  paint.strokeStyle = colors.edge;
  paint.lineWidth = 0.008;
  paint.stroke();
  paint.fillRect(-0.225, -0.362, 0.14, 0.05);
  paint.fillStyle = colors.ivory;
  paint.fillRect(KEYS.from, KEYS.y, KEYS.to - KEYS.from, 0.018);
  paint.fillStyle = colors.black;
  for (let key = 1; key < KEY_COUNT; key += 1) {
    paint.fillRect(KEYS.from + ((KEYS.to - KEYS.from) * key) / KEY_COUNT - 0.0015, KEYS.y, 0.004, 0.011);
  }
  // Notes on their stand.
  paint.fillStyle = colors.ivory;
  paint.beginPath();
  paint.moveTo(-0.075, -0.44);
  paint.lineTo(-0.045, -0.54);
  paint.lineTo(0.03, -0.54);
  paint.lineTo(0, -0.44);
  paint.closePath();
  paint.fill();

  // The bench and the pianist.
  paint.fillStyle = colors.darkWood;
  paint.fillRect(-0.43, -0.215, 0.2, 0.03);
  paint.fillRect(-0.41, -0.19, 0.018, 0.19);
  paint.fillRect(-0.27, -0.19, 0.018, 0.19);
  const left = liftAt(beat, 1) * 0.03 * groove;
  const right = liftAt(beat, 0.5, 0.25) * 0.03 * groove;
  drawPerson(playing, BODY, PIANIST);
  drawLap(playing, BODY);
  drawLeg(
    playing,
    [
      [-0.325, -0.212],
      [-0.165, -0.222],
      [-0.168, -0.026],
    ],
    1,
  );
  // The far arm first.
  drawArm(playing, BODY, PIANIST, 1, [-0.118, -0.404 - right]);
  drawArm(playing, BODY, PIANIST, -1, [-0.186, -0.4 - left]);
}

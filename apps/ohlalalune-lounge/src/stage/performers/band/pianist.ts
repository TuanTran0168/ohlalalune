import { clothed, drawPerson, hand, type Playing, shoe, sleeve } from "./musician";
import { PIANIST } from "./people";
import { liftAt } from "./strokes";

const KEYS = { from: -0.2, to: -0.075, y: -0.372 };
const KEY_COUNT = 9;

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
  clothed(
    paint,
    [
      [-0.32, -0.215],
      [-0.15, -0.225],
      [-0.155, -0.03],
    ],
    0.062,
    colors.trousers,
  );
  shoe(paint, -0.15, -0.012, 1, colors);
  drawPerson(
    playing,
    { hips: [-0.335, -0.19], shoulders: [-0.315, -0.53], half: 0.082, head: [-0.295, -0.635], facing: 1 },
    "jacket",
    PIANIST,
  );
  const left = liftAt(beat, 1) * 0.034 * groove;
  const right = liftAt(beat, 0.5, 0.25) * 0.03 * groove;
  const arms = sleeve(colors, "jacket");
  clothed(
    paint,
    [
      [-0.33, -0.48],
      [-0.3, -0.36],
      [-0.175, -0.385 - left],
    ],
    0.044,
    colors.trousers,
  );
  hand(paint, -0.16, -0.386 - left, colors);
  clothed(
    paint,
    [
      [-0.3, -0.48],
      [-0.24, -0.365],
      [-0.13, -0.395 - right],
    ],
    0.046,
    arms,
  );
  hand(paint, -0.112, -0.392 - right, colors);
}

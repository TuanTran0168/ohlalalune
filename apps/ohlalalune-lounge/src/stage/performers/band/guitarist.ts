import { clothed, drawPerson, hand, limb, oval, type Playing, shoe, sleeve } from "./musician";
import { GUITARIST } from "./people";
import { strokeAt } from "./strokes";

/** Sits on a high stool with an acoustic guitar. */
export function drawGuitarist(playing: Playing): void {
  const { beat, colors, groove, nod, paint } = playing;
  paint.fillStyle = colors.wood;
  paint.beginPath();
  paint.roundRect(-0.08, -0.3, 0.19, 0.03, 0.012);
  paint.fill();
  limb(
    paint,
    [
      [-0.05, -0.28],
      [-0.085, -0.01],
    ],
    0.016,
    colors.darkWood,
  );
  limb(
    paint,
    [
      [0.08, -0.28],
      [0.115, -0.01],
    ],
    0.016,
    colors.darkWood,
  );
  limb(
    paint,
    [
      [-0.07, -0.12],
      [0.1, -0.12],
    ],
    0.012,
    colors.darkWood,
  );
  clothed(
    paint,
    [
      [0.06, -0.31],
      [0.07, -0.2],
      [0.03, -0.125],
    ],
    0.062,
    colors.trousers,
  );
  shoe(paint, 0.02, -0.115, -1, colors);
  drawPerson(
    playing,
    { hips: [0.015, -0.29], shoulders: [0.02, -0.63], half: 0.088, head: [0.012, -0.735], facing: -1 },
    "waistcoat",
    GUITARIST,
  );
  clothed(
    paint,
    [
      [-0.01, -0.31],
      [-0.15, -0.31],
      [-0.145, -0.03],
    ],
    0.064,
    colors.trousers,
  );
  shoe(paint, -0.155, -0.012, -1, colors);

  const strum = strokeAt(beat, 0.5) * 0.055 * groove;
  clothed(
    paint,
    [
      [-0.055, -0.58],
      [-0.165, -0.47],
      [-0.235, -0.43 + nod],
    ],
    0.044,
    sleeve(colors, "waistcoat"),
  );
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
  hand(paint, -0.24, -0.415 + nod, colors);
  clothed(
    paint,
    [
      [0.095, -0.58],
      [0.165, -0.44],
      [0.02, -0.4 + strum],
    ],
    0.046,
    sleeve(colors, "waistcoat"),
  );
  hand(paint, 0, -0.395 + strum, colors);
}

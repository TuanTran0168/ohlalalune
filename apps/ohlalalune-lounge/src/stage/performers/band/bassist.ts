import { clothed, drawPerson, hand, oval, type Playing, shoe, sleeve } from "./musician";
import { BASSIST } from "./people";
import { strokeAt } from "./strokes";

/** A double bass, plucked. */
export function drawBassist(playing: Playing): void {
  const { beat, colors, groove, nod, paint } = playing;
  clothed(
    paint,
    [
      [0.11, -0.42],
      [0.08, -0.02],
    ],
    0.066,
    colors.trousers,
  );
  clothed(
    paint,
    [
      [0.18, -0.42],
      [0.2, -0.02],
    ],
    0.066,
    colors.trousers,
  );
  shoe(paint, 0.07, -0.01, -1, colors);
  shoe(paint, 0.205, -0.01, 1, colors);
  drawPerson(
    playing,
    { hips: [0.145, -0.38], shoulders: [0.135, -0.75], half: 0.096, head: [0.125, -0.855], facing: -1 },
    "jacket",
    BASSIST,
  );

  paint.save();
  paint.rotate(-0.07);
  const shine = paint.createLinearGradient(-0.16, 0, 0.16, 0);
  shine.addColorStop(0, colors.darkWood);
  shine.addColorStop(0.4, colors.wood);
  shine.addColorStop(1, colors.darkWood);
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
  paint.fillRect(-0.05, -0.285, 0.1, 0.012);
  oval(paint, 0, -0.985, 0.028, 0.026, colors.darkWood);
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

  const arms = sleeve(colors, "jacket");
  const pluck = strokeAt(beat, 1) * 0.03 * groove;
  clothed(
    paint,
    [
      [0.06, -0.71],
      [-0.02, -0.64],
      [-0.055, -0.79 + nod],
    ],
    0.046,
    arms,
  );
  hand(paint, -0.06, -0.805 + nod, colors);
  clothed(
    paint,
    [
      [0.21, -0.7],
      [0.225, -0.5],
      [0.04 + pluck, -0.4],
    ],
    0.048,
    arms,
  );
  hand(paint, 0.018 + pluck, -0.392, colors);
}

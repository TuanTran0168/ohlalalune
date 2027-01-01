import { clothed, drawPerson, hand, limb, type Playing, shoe, sleeve } from "./musician";
import { KEYBOARDIST } from "./people";
import { liftAt } from "./strokes";

/** A stage piano on crossed legs, played standing. It goes where no grand piano can. */
export function drawKeyboardist(playing: Playing): void {
  const { beat, colors, groove, paint } = playing;
  clothed(
    paint,
    [
      [-0.035, -0.4],
      [-0.05, -0.02],
    ],
    0.062,
    colors.trousers,
  );
  clothed(
    paint,
    [
      [0.035, -0.4],
      [0.05, -0.02],
    ],
    0.062,
    colors.trousers,
  );
  shoe(paint, -0.055, -0.01, -1, colors);
  shoe(paint, 0.055, -0.01, 1, colors);
  drawPerson(
    playing,
    { hips: [0, -0.38], shoulders: [0, -0.725], half: 0.092, head: [0, -0.83], facing: 0 },
    "waistcoat",
    KEYBOARDIST,
  );
  const arms = sleeve(colors, "waistcoat");
  const left = liftAt(beat, 1) * 0.032 * groove;
  const right = liftAt(beat, 0.5, 0.25) * 0.032 * groove;
  clothed(
    paint,
    [
      [-0.085, -0.68],
      [-0.135, -0.545],
      [-0.09, -0.465 - left],
    ],
    0.044,
    arms,
  );
  clothed(
    paint,
    [
      [0.085, -0.68],
      [0.135, -0.545],
      [0.09, -0.465 - right],
    ],
    0.044,
    arms,
  );
  hand(paint, -0.086, -0.455 - left, colors);
  hand(paint, 0.086, -0.455 - right, colors);

  limb(
    paint,
    [
      [-0.17, -0.02],
      [0.17, -0.4],
    ],
    0.018,
    colors.black,
  );
  limb(
    paint,
    [
      [0.17, -0.02],
      [-0.17, -0.4],
    ],
    0.018,
    colors.black,
  );
  // The audience sees its back.
  paint.fillStyle = colors.black;
  paint.strokeStyle = colors.edge;
  paint.lineWidth = 0.007;
  paint.beginPath();
  paint.roundRect(-0.3, -0.455, 0.6, 0.07, 0.014);
  paint.fill();
  paint.stroke();
  paint.fillStyle = colors.ivory;
  paint.fillRect(-0.28, -0.462, 0.56, 0.009);
  paint.fillStyle = colors.wood;
  paint.fillRect(-0.3, -0.455, 0.024, 0.07);
  paint.fillRect(0.276, -0.455, 0.024, 0.07);
}

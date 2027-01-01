import { clothed, drawPerson, hand, limb, oval, type Playing, shoe, sleeve } from "./musician";
import { SAXOPHONIST } from "./people";

const PADS = [
  [-0.052, -0.53],
  [-0.062, -0.48],
  [-0.072, -0.43],
  [-0.08, -0.38],
] as const;

/** Leans back a little with an alto saxophone. */
export function drawSaxophonist(playing: Playing): void {
  const { colors, nod, paint } = playing;
  clothed(
    paint,
    [
      [-0.03, -0.42],
      [-0.055, -0.02],
    ],
    0.066,
    colors.trousers,
  );
  clothed(
    paint,
    [
      [0.045, -0.42],
      [0.075, -0.02],
    ],
    0.066,
    colors.trousers,
  );
  shoe(paint, -0.065, -0.01, -1, colors);
  shoe(paint, 0.075, -0.01, 1, colors);
  paint.save();
  paint.translate(0, -0.4);
  paint.rotate(0.05 + nod * 4);
  paint.translate(0, 0.4);
  drawPerson(
    playing,
    { hips: [0.01, -0.38], shoulders: [0.015, -0.74], half: 0.096, head: [0.005, -0.845], facing: -1 },
    "jacket",
    SAXOPHONIST,
  );
  const arms = sleeve(colors, "jacket");
  clothed(
    paint,
    [
      [0.1, -0.69],
      [0.12, -0.52],
      [-0.045, -0.41],
    ],
    0.048,
    arms,
  );

  const metal = paint.createLinearGradient(-0.14, -0.6, 0.02, -0.4);
  metal.addColorStop(0, colors.brass);
  metal.addColorStop(1, colors.brassShade);
  // The mouthpiece stays at the lips, and the neck of the saxophone bends after it.
  const lips = { x: -0.021 + nod * 0.4, y: -0.795 + nod * 0.35 };
  limb(
    paint,
    [
      [lips.x, lips.y],
      [lips.x - 0.03, lips.y + 0.003],
    ],
    0.012,
    colors.black,
  );
  paint.lineCap = "round";
  paint.strokeStyle = metal;
  paint.lineWidth = 0.016;
  paint.beginPath();
  paint.moveTo(lips.x - 0.027, lips.y + 0.003);
  paint.quadraticCurveTo(lips.x - 0.053, lips.y + 0.02, -0.05, -0.7);
  paint.stroke();
  paint.fillStyle = metal;
  paint.beginPath();
  paint.moveTo(-0.06, -0.7);
  paint.lineTo(-0.042, -0.7);
  paint.lineTo(-0.055, -0.34);
  paint.bezierCurveTo(-0.06, -0.26, -0.17, -0.26, -0.18, -0.34);
  paint.lineTo(-0.225, -0.5);
  paint.lineTo(-0.115, -0.5);
  paint.lineTo(-0.128, -0.36);
  paint.bezierCurveTo(-0.125, -0.33, -0.098, -0.33, -0.095, -0.36);
  paint.closePath();
  paint.fill();
  oval(paint, -0.17, -0.5, 0.056, 0.017, colors.brass, 0.05);
  oval(paint, -0.17, -0.499, 0.043, 0.011, colors.brassShade, 0.05);
  for (const [x, y] of PADS) oval(paint, x, y, 0.011, 0.011, colors.chrome);
  hand(paint, -0.055, -0.405, colors);
  clothed(
    paint,
    [
      [-0.075, -0.69],
      [-0.13, -0.6],
      [-0.06, -0.57],
    ],
    0.044,
    arms,
  );
  hand(paint, -0.05, -0.565, colors);
  paint.restore();
}

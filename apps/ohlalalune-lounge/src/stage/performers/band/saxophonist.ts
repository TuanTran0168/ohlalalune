import { drawHead, drawTorso, hand, limb, oval, type Playing, shoe, sleeve } from "./musician";

const PADS = [
  [-0.052, -0.53],
  [-0.062, -0.48],
  [-0.072, -0.43],
  [-0.08, -0.38],
] as const;

/** Leans back a little with an alto saxophone. */
export function drawSaxophonist(playing: Playing): void {
  const { colors, nod, paint } = playing;
  limb(
    paint,
    [
      [-0.03, -0.42],
      [-0.055, -0.02],
    ],
    0.066,
    colors.suitShade,
  );
  limb(
    paint,
    [
      [0.045, -0.42],
      [0.075, -0.02],
    ],
    0.066,
    colors.suitShade,
  );
  shoe(paint, -0.065, -0.01, -1, colors);
  shoe(paint, 0.075, -0.01, 1, colors);
  paint.save();
  paint.translate(0, -0.4);
  paint.rotate(0.05 + nod * 4);
  paint.translate(0, 0.4);
  drawTorso(playing, { hips: [0.01, -0.38], shoulders: [0.015, -0.74], half: 0.096 }, "jacket");
  drawHead(playing, 0.005, -0.845, -1, "short");
  const arms = sleeve(colors, "jacket");
  limb(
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
  // Mouthpiece, neck and the tube that gets wider down to the bow.
  limb(
    paint,
    [
      [-0.026, -0.805],
      [-0.055, -0.8],
    ],
    0.012,
    colors.black,
  );
  paint.lineCap = "round";
  paint.strokeStyle = metal;
  paint.lineWidth = 0.016;
  paint.beginPath();
  paint.moveTo(-0.05, -0.8);
  paint.quadraticCurveTo(-0.075, -0.78, -0.05, -0.7);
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
  limb(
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

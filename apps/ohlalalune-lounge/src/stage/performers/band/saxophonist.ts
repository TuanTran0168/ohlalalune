import { css, mix, WHITE } from "@/stage/drawing/color";
import { inside, soft } from "@/stage/performers/modelling";

import { boomMicrophone, oval, rod } from "./gear";
import { type BandColors, underLamps } from "./light";
import { drawArm, drawPerson, drawStandingLegs } from "./musician";
import { SAXOPHONIST } from "./people";
import type { Body, Playing } from "./playing";

const BODY: Body = { hips: [0.01, -0.4], shoulders: [0.015, -0.74], half: 0.102, facing: -1 };
const PEARLS = [
  [-0.05, -0.61],
  [-0.053, -0.585],
  [-0.056, -0.56],
  [-0.064, -0.48],
  [-0.067, -0.455],
  [-0.07, -0.43],
] as const;
/** The big pads, lower down. */
const CUPS = [
  [-0.084, -0.53, 0.0115],
  [-0.086, -0.5, 0.0125],
  [-0.06, -0.385, 0.0145],
  [-0.066, -0.348, 0.015],
] as const;

/** Leans back a little with a tenor saxophone, close to a microphone. */
export function drawSaxophonist(playing: Playing): void {
  const { colors, nod, paint } = playing;
  drawStandingLegs(playing, BODY.hips);
  paint.save();
  paint.translate(0, -0.4);
  paint.rotate(0.05 + nod * 4);
  paint.translate(0, 0.4);
  drawPerson(playing, BODY, SAXOPHONIST);
  // The cord around the neck carries the weight.
  rod(
    paint,
    [
      [0.03, -0.765],
      [-0.045, -0.6],
    ],
    0.006,
    colors.black,
  );
  drawArm(playing, BODY, SAXOPHONIST, 1, [-0.022, -0.45]);
  // The mouthpiece stays at the lips, and the neck of the saxophone bends after it.
  const lips = { x: -0.021 + nod * 0.4, y: -0.795 + nod * 0.35 };
  rod(
    paint,
    [
      [lips.x, lips.y],
      [lips.x - 0.03, lips.y + 0.003],
    ],
    0.0125,
    colors.black,
  );
  const metal = metalOf(playing);
  paint.lineCap = "round";
  paint.strokeStyle = metal;
  paint.lineWidth = 0.0165;
  paint.beginPath();
  paint.moveTo(lips.x - 0.027, lips.y + 0.003);
  paint.bezierCurveTo(lips.x - 0.06, lips.y + 0.006, -0.05, -0.75, -0.046, -0.71);
  paint.stroke();
  drawHorn(playing, metal);
  drawArm(playing, BODY, SAXOPHONIST, -1, [-0.096, -0.585]);
  paint.restore();
  boomMicrophone(paint, colors, -0.33, [-0.222, -0.545]);
}

/** Gold, with the lamps running down one side of it. */
function metalOf({ colors, paint }: Playing): CanvasGradient {
  const { dark, gold, glint } = goldOf(colors);
  const metal = paint.createLinearGradient(-0.2, -0.5, -0.02, -0.44);
  for (const [stop, color] of [
    [0, gold],
    [0.16, glint],
    [0.3, gold],
    [0.52, dark],
    [0.68, gold],
    [0.78, glint],
    [0.88, gold],
    [1, dark],
  ] as const)
    metal.addColorStop(stop, css(color));
  return metal;
}

const goldOf = (colors: BandColors) => {
  const gold = underLamps(colors, [240, 184, 82], 0.18);
  return { gold, dark: underLamps(colors, [146, 92, 32], 0.12), glint: mix(gold, WHITE, 0.6 * colors.brightness) };
};

/** A tube that widens all the way down, around the bow and up into the bell. */
function drawHorn({ colors, paint }: Playing, metal: CanvasGradient): void {
  const { dark, gold, glint } = goldOf(colors);
  paint.fillStyle = metal;
  paint.beginPath();
  paint.moveTo(-0.055, -0.715);
  paint.lineTo(-0.036, -0.715);
  paint.bezierCurveTo(-0.04, -0.58, -0.044, -0.46, -0.044, -0.34);
  paint.bezierCurveTo(-0.044, -0.236, -0.19, -0.226, -0.198, -0.34);
  paint.bezierCurveTo(-0.202, -0.42, -0.214, -0.47, -0.246, -0.522);
  paint.lineTo(-0.116, -0.516);
  paint.bezierCurveTo(-0.136, -0.46, -0.142, -0.4, -0.138, -0.345);
  paint.bezierCurveTo(-0.134, -0.312, -0.1, -0.312, -0.096, -0.345);
  paint.bezierCurveTo(-0.092, -0.46, -0.066, -0.58, -0.055, -0.715);
  paint.closePath();
  paint.fill();
  inside(paint, () => {
    soft(paint, -0.12, -0.262, 0.09, 0.034, dark, 0.8);
    soft(paint, -0.205, -0.44, 0.014, 0.08, glint, 0.5);
  });
  oval(paint, -0.181, -0.519, 0.067, 0.0195, css(gold), 0.045);
  oval(paint, -0.18, -0.518, 0.055, 0.0135, css(underLamps(colors, [84, 46, 16], 0.06)), 0.045);
  soft(paint, -0.2, -0.521, 0.03, 0.007, glint, 0.5);
  // The rods that the keys turn on, and the keys.
  rod(
    paint,
    [
      [-0.064, -0.68],
      [-0.082, -0.37],
    ],
    0.0035,
    css(glint),
  );
  for (const [x, y, radius] of CUPS) {
    oval(paint, x, y, radius, radius * 0.94, css(dark));
    oval(paint, x - 0.001, y - 0.0015, radius * 0.82, radius * 0.76, css(gold));
    soft(paint, x - 0.003, y - 0.004, radius * 0.5, radius * 0.4, glint, 0.9);
  }
  for (const [x, y] of PEARLS) oval(paint, x, y, 0.0062, 0.0062, colors.ivory);
}

/** Guitars and basses made of one piece of wood, with a strap and pickups. */
import { type Color, css, mix, WHITE } from "@/stage/drawing/color";
import { FULL_TURN, type Point } from "@/stage/drawing/numbers";
import { inside, soft } from "@/stage/performers/modelling";

import { fretboard, oval, rod, strings } from "./gear";
import { clothOf, underLamps } from "./light";
import { type Body, type Playing, topOf } from "./playing";

export interface SolidGuitar {
  /** Where its bridge hangs, and how far its neck points up. */
  at: Point;
  turn: number;
  /** From the middle of the body to the nut. */
  neck: number;
  size: number;
  strings: number;
  color: Color;
}

const PICKGUARD: Color = [240, 232, 220];
const MAPLE: Color = [224, 170, 104];
const STRAP: Color = [36, 27, 31];
const PICKUPS = [-0.042, -0.006, 0.03] as const;
const STRING_SPREAD = 0.0095;

/** Runs from the upper horn over the far shoulder. */
export function drawStrap({ colors, nod, paint }: Playing, body: Body, { at: [x, y], size }: SolidGuitar): void {
  const shoulder: Point = [topOf(body, nod) - body.half * 0.5, body.shoulders[1] - 0.008];
  rod(paint, [shoulder, [x + 0.1 * size, y - 0.02]], 0.02, css(underLamps(colors, STRAP, 0.14)));
}

export function drawSolidGuitar(playing: Playing, guitar: SolidGuitar): void {
  const { colors, nod, paint } = playing;
  const { at, color, neck, size, turn } = guitar;
  const { bright, shade } = clothOf(colors, color);
  const half = guitar.strings > 4 ? 0.0125 : 0.0115;
  paint.save();
  paint.translate(...at);
  paint.rotate(turn + nod * 0.6);
  fretboard(paint, colors, -0.02, -neck, half, colors.darkWood);
  drawHeadstock(playing, guitar, half);

  paint.scale(size, size);
  const lacquered = paint.createRadialGradient(0.01, -0.02, 0.01, 0.03, 0.01, 0.15);
  lacquered.addColorStop(0, css(mix(bright, WHITE, 0.24 * colors.brightness)));
  lacquered.addColorStop(0.45, css(bright));
  lacquered.addColorStop(1, css(mix(shade, bright, 0.2)));
  paint.fillStyle = lacquered;
  paint.beginPath();
  // The upper horn reaches further up the neck than the lower one.
  paint.moveTo(-0.055, -0.012);
  paint.bezierCurveTo(-0.07, -0.03, -0.1, -0.045, -0.092, -0.068);
  paint.bezierCurveTo(-0.07, -0.09, -0.02, -0.062, 0.02, -0.062);
  paint.bezierCurveTo(0.07, -0.064, 0.135, -0.1, 0.15, -0.03);
  paint.bezierCurveTo(0.158, 0.03, 0.14, 0.09, 0.08, 0.088);
  paint.bezierCurveTo(0.04, 0.084, 0.02, 0.062, -0.01, 0.064);
  paint.bezierCurveTo(-0.05, 0.068, -0.078, 0.08, -0.08, 0.056);
  paint.bezierCurveTo(-0.08, 0.036, -0.06, 0.03, -0.055, 0.012);
  paint.closePath();
  paint.fill();
  inside(paint, () => {
    soft(paint, 0.09, 0.07, 0.09, 0.035, shade, 0.8);
    soft(paint, 0.02, -0.055, 0.08, 0.012, WHITE, 0.4 * colors.brightness);
    paint.fillStyle = css(underLamps(colors, PICKGUARD, 0.16));
    paint.beginPath();
    paint.moveTo(-0.06, 0.011);
    paint.bezierCurveTo(-0.06, 0.05, -0.02, 0.05, 0.016, 0.052);
    paint.bezierCurveTo(0.05, 0.056, 0.078, 0.07, 0.088, 0.05);
    paint.bezierCurveTo(0.076, 0.03, 0.05, 0.02, 0.05, -0.022);
    paint.lineTo(-0.056, -0.022);
    paint.closePath();
    paint.fill();
  });
  paint.scale(1 / size, 1 / size);

  paint.fillStyle = colors.darkWood;
  paint.fillRect(-0.07 * size, -half, 0.03 * size, half * 2);
  paint.fillStyle = colors.black;
  for (const pickup of PICKUPS) {
    paint.beginPath();
    paint.roundRect(pickup * size - 0.005, -0.0145, 0.0115, 0.029, 0.005);
    paint.fill();
  }
  paint.fillStyle = colors.chrome;
  paint.beginPath();
  paint.roundRect(0.056 * size, -0.0165, 0.018, 0.033, 0.004);
  paint.fill();
  for (const [x, y] of [
    [0.066, 0.036],
    [0.082, 0.05],
  ] as const)
    oval(paint, x * size, y * size, 0.0068, 0.0068, colors.ivory);
  strings(paint, colors, -neck, 0.064 * size, guitar.strings, STRING_SPREAD);
  paint.restore();
}

/** All the pegs on one side. */
function drawHeadstock({ colors, paint }: Playing, { neck, strings: count }: SolidGuitar, neckHalf: number): void {
  const maple = underLamps(colors, MAPLE, 0.16);
  paint.fillStyle = css(maple);
  paint.beginPath();
  paint.moveTo(-neck + 0.002, neckHalf * 0.8);
  paint.lineTo(-neck - 0.07, neckHalf * 1.1);
  paint.quadraticCurveTo(-neck - 0.088, -0.006, -neck - 0.072, -0.022);
  paint.lineTo(-neck - 0.012, -0.02);
  paint.quadraticCurveTo(-neck, -0.018, -neck + 0.002, -neckHalf * 0.8);
  paint.closePath();
  paint.fill();
  paint.fillStyle = colors.chrome;
  paint.beginPath();
  for (let peg = 0; peg < count; peg += 1) {
    const x = -neck - 0.014 - (0.054 * peg) / (count - 1);
    paint.moveTo(x + 0.0042, -0.027);
    paint.arc(x, -0.027, 0.0042, 0, FULL_TURN);
  }
  paint.fill();
}

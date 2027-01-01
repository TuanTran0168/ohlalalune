/** What every haircut is made of: a tone, strands, curls and the shine of the lamps. */
import type { Paint } from "@/stage/drawing/brush";
import { type Color, css, mix } from "@/stage/drawing/color";
import { FULL_TURN, type Point } from "@/stage/drawing/numbers";

import type { Head } from "./face";
import { hairTone, inside, soft } from "./modelling";

const BLACK: Color = [0, 0, 0];
const STRANDS = 26;
/** Neighbouring strands differ in how much light they catch. */
const STRAND_TONES = [0.34, -0.5, 0.16, -0.3, 0.46, -0.4, 0.08] as const;

export type Curl = readonly [x: number, y: number, size: number];

function strandColor(hair: Color, light: Color, index: number): string {
  const tone = STRAND_TONES[index % STRAND_TONES.length] ?? 0;
  return tone > 0 ? css(mix(hair, light, tone), 0.42) : css(mix(hair, BLACK, -tone), 0.5);
}

/** Hair that is combed away from `crown` and lies over the forehead and the temples. */
export function combedHair(paint: Paint, { hair, light }: Head, crown: Point, outline: () => void): void {
  paint.fillStyle = hairTone(paint, hair, light);
  paint.beginPath();
  outline();
  paint.fill();
  inside(paint, () => {
    paint.lineWidth = 0.0016;
    for (let strand = 0; strand <= STRANDS; strand += 1) {
      const across = (strand / STRANDS) * 2 - 1;
      paint.strokeStyle = strandColor(hair, light, strand);
      paint.beginPath();
      paint.moveTo(crown[0] + across * 0.012, crown[1]);
      paint.quadraticCurveTo(
        across * 0.062,
        -0.152 + across * across * 0.03,
        across * 0.066,
        -0.03 - (1 - Math.abs(across)) * 0.07,
      );
      paint.stroke();
    }
    soft(paint, -0.016, -0.139, 0.034, 0.011, mix(hair, light, 0.75), 0.4);
  });
}

/** Hair that hangs down to `bottom`, behind the face or over the shoulders. */
export function hangingHair(paint: Paint, { hair, light }: Head, bottom: number, outline: () => void): void {
  const inShade = mix(hair, BLACK, 0.3);
  paint.fillStyle = hairTone(paint, inShade, light, -0.12, bottom);
  paint.beginPath();
  outline();
  paint.fill();
  inside(paint, () => {
    paint.lineWidth = 0.002;
    for (let strand = 0; strand <= STRANDS; strand += 1) {
      const across = (strand / STRANDS) * 2 - 1;
      paint.strokeStyle = strandColor(inShade, light, strand + 2);
      paint.beginPath();
      paint.moveTo(across * 0.05, -0.15);
      paint.bezierCurveTo(across * 0.085, -0.05, across * 0.07, bottom * 0.4, across * 0.1, bottom + 0.02);
      paint.stroke();
    }
  });
}

const RINGLETS = 7;
/** Spreads any number of them without two on one line. */
const GOLDEN_ANGLE = 2.4;

/** Ringlets that lie over each other, in bunches of this size at these places. */
export function curlyHair(paint: Paint, { hair, light }: Head, curls: readonly Curl[]): void {
  paint.fillStyle = css(mix(hair, BLACK, 0.3), 1);
  paint.beginPath();
  for (const [x, y, size] of curls) {
    paint.moveTo(x + size, y);
    paint.arc(x, y, size, 0, FULL_TURN);
  }
  paint.fill();
  paint.lineCap = "round";
  for (const [bunch, [x, y, size]] of curls.entries()) {
    for (let ringlet = 0; ringlet < RINGLETS; ringlet += 1) {
      const turn = (ringlet + bunch) * GOLDEN_ANGLE;
      const away = size * (0.25 + 0.5 * (ringlet / RINGLETS));
      const radius = size * (0.28 + 0.06 * (ringlet % 3));
      const isLit = Math.cos(turn) + Math.sin(turn) < 0.2;
      paint.strokeStyle = css(isLit ? mix(hair, light, 0.12 + 0.05 * (ringlet % 4)) : mix(hair, BLACK, 0.1 * (ringlet % 4)), 1);
      paint.lineWidth = size * 0.15;
      paint.beginPath();
      paint.arc(x + Math.cos(turn) * away, y + Math.sin(turn) * away, radius, turn, turn + Math.PI * 1.25);
      paint.stroke();
    }
  }
}

/** Where hair meets skin it is thinner, and the skin below is a little darker. */
export function hairline(paint: Paint, { hair }: Head): void {
  soft(paint, 0, -0.113, 0.044, 0.014, hair, 0.34);
}

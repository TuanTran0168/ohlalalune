import type { Paint } from "@/stage/drawing/brush";
import { css, mix } from "@/stage/drawing/color";
import { FULL_TURN } from "@/stage/drawing/numbers";

import { type Cloth, drawHairShine, type Posture } from "./singerParts";

/** Drawn from the top of the neck, after the face. A turban takes the cloth of the clothes. */
export type DrawManHair = (paint: Paint, posture: Posture, cloth: Cloth) => void;

const CURLS = [
  [-0.05, -0.098, 0.014],
  [-0.046, -0.121, 0.017],
  [-0.026, -0.14, 0.018],
  [-0.002, -0.148, 0.018],
  [0.024, -0.142, 0.018],
  [0.045, -0.123, 0.017],
  [0.05, -0.099, 0.014],
  [-0.032, -0.114, 0.014],
  [-0.011, -0.121, 0.015],
  [0.013, -0.12, 0.015],
  [0.034, -0.113, 0.014],
] as const;

function short(paint: Paint, posture: Posture): void {
  paint.fillStyle = css(posture.hair, 1);
  paint.beginPath();
  paint.moveTo(-0.049, -0.066);
  paint.bezierCurveTo(-0.066, -0.13, -0.038, -0.158, 0.006, -0.156);
  paint.bezierCurveTo(0.05, -0.154, 0.062, -0.116, 0.049, -0.064);
  paint.bezierCurveTo(0.047, -0.088, 0.042, -0.1, 0.032, -0.106);
  paint.bezierCurveTo(0.008, -0.098, -0.016, -0.1, -0.034, -0.114);
  paint.bezierCurveTo(-0.042, -0.1, -0.046, -0.086, -0.049, -0.066);
  paint.fill();
  drawHairShine(paint, posture, -0.138, 0.03);
}

/** Parted on the side, and combed flat. */
function sideParted(paint: Paint, posture: Posture): void {
  paint.fillStyle = css(posture.hair, 1);
  paint.beginPath();
  paint.moveTo(-0.049, -0.07);
  paint.bezierCurveTo(-0.06, -0.122, -0.044, -0.148, -0.012, -0.15);
  paint.bezierCurveTo(0.046, -0.158, 0.062, -0.118, 0.049, -0.07);
  paint.bezierCurveTo(0.048, -0.09, 0.046, -0.098, 0.04, -0.104);
  paint.bezierCurveTo(0.016, -0.106, -0.012, -0.112, -0.03, -0.126);
  paint.bezierCurveTo(-0.038, -0.11, -0.046, -0.094, -0.049, -0.07);
  paint.fill();
  paint.strokeStyle = css(mix(posture.skin, posture.hair, 0.45), 0.9);
  paint.lineWidth = 0.0025;
  paint.beginPath();
  paint.moveTo(-0.03, -0.126);
  paint.quadraticCurveTo(-0.026, -0.14, -0.016, -0.149);
  paint.stroke();
  drawHairShine(paint, posture, -0.134, 0.022);
}

function curly(paint: Paint, { hair, light }: Posture): void {
  paint.fillStyle = css(hair, 1);
  paint.beginPath();
  for (const [x, y, size] of CURLS) {
    paint.moveTo(x + size, y);
    paint.arc(x, y, size, 0, FULL_TURN);
  }
  paint.fill();
  paint.strokeStyle = css(mix(hair, light, 0.42), 0.65);
  paint.lineWidth = 0.003;
  paint.lineCap = "round";
  paint.beginPath();
  for (const [x, y, size] of CURLS) {
    paint.moveTo(x - size * 0.55, y);
    paint.arc(x, y, size * 0.55, Math.PI, Math.PI * 1.75);
  }
  paint.stroke();
}

/** Pulled back into a knot on the crown. */
function bun(paint: Paint, posture: Posture): void {
  const { hair } = posture;
  paint.fillStyle = css(hair, 1);
  paint.beginPath();
  paint.ellipse(0.008, -0.162, 0.024, 0.021, 0.2, 0, FULL_TURN);
  paint.fill();
  paint.strokeStyle = css(mix(hair, [0, 0, 0], 0.5), 0.8);
  paint.lineWidth = 0.004;
  paint.beginPath();
  paint.moveTo(-0.012, -0.147);
  paint.quadraticCurveTo(0.008, -0.139, 0.028, -0.146);
  paint.stroke();
  paint.fillStyle = css(hair, 1);
  paint.beginPath();
  paint.moveTo(-0.049, -0.07);
  paint.bezierCurveTo(-0.058, -0.126, -0.036, -0.15, 0.004, -0.149);
  paint.bezierCurveTo(0.042, -0.149, 0.058, -0.122, 0.049, -0.07);
  paint.bezierCurveTo(0.046, -0.1, 0.03, -0.121, 0, -0.123);
  paint.bezierCurveTo(-0.03, -0.121, -0.046, -0.1, -0.049, -0.07);
  paint.fill();
  drawHairShine(paint, posture, -0.137, 0.028);
}

/** Combed back from a high forehead. */
function sweptBack(paint: Paint, posture: Posture): void {
  paint.fillStyle = css(posture.hair, 1);
  paint.beginPath();
  paint.moveTo(-0.05, -0.062);
  paint.bezierCurveTo(-0.066, -0.122, -0.046, -0.158, -0.002, -0.16);
  paint.bezierCurveTo(0.046, -0.16, 0.066, -0.12, 0.05, -0.062);
  paint.bezierCurveTo(0.05, -0.088, 0.044, -0.11, 0.028, -0.12);
  paint.quadraticCurveTo(0.012, -0.118, 0.002, -0.112);
  paint.quadraticCurveTo(-0.014, -0.12, -0.03, -0.12);
  paint.bezierCurveTo(-0.044, -0.108, -0.05, -0.088, -0.05, -0.062);
  paint.fill();
  paint.strokeStyle = css(mix(posture.hair, [60, 52, 62], 0.5), 0.6);
  paint.lineWidth = 0.0024;
  paint.beginPath();
  for (const strand of [-0.026, -0.012, 0.004, 0.019, 0.032]) {
    paint.moveTo(strand, -0.121);
    paint.quadraticCurveTo(strand * 1.25, -0.142, strand * 0.9 + 0.006, -0.156);
  }
  paint.stroke();
}

function turban(paint: Paint, { hair }: Posture, cloth: Cloth): void {
  paint.fillStyle = css(hair, 1);
  paint.beginPath();
  paint.ellipse(0, -0.112, 0.046, 0.04, 0, Math.PI, FULL_TURN);
  paint.fill();
  paint.fillStyle = css(cloth.middle, 1);
  paint.beginPath();
  paint.ellipse(0, -0.106, 0.061, 0.031, 0, Math.PI, FULL_TURN);
  paint.ellipse(0, -0.104, 0.061, 0.014, 0, 0, Math.PI);
  paint.fill();
  paint.strokeStyle = css(cloth.shadow, 0.7);
  paint.lineWidth = 0.004;
  paint.beginPath();
  for (const height of [0.008, 0.017, 0.025]) {
    paint.moveTo(-0.058, -0.104 - height * 0.4);
    paint.quadraticCurveTo(0, -0.098 - height * 1.7, 0.058, -0.104 - height * 0.4);
  }
  paint.stroke();
}

export const MAN_HAIR = { short, sideParted, curly, bun, sweptBack, turban } satisfies Record<string, DrawManHair>;

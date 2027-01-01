import type { Paint } from "@/stage/drawing/brush";
import { css, mix } from "@/stage/drawing/color";
import { FULL_TURN } from "@/stage/drawing/numbers";

import type { Head } from "./face";
import { combedHair, type Curl, curlyHair, hairline } from "./hairParts";
import { fold, inside } from "./modelling";
import { type Cloth, drape } from "./singerParts";

/** Drawn from the top of the neck, after the face. A turban takes the cloth of the clothes. */
export type DrawManHair = (paint: Paint, head: Head, cloth: Cloth) => void;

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
] as const satisfies readonly Curl[];

function short(paint: Paint, head: Head): void {
  hairline(paint, head);
  combedHair(paint, head, [-0.02, -0.152], () => {
    paint.moveTo(-0.049, -0.066);
    paint.bezierCurveTo(-0.066, -0.13, -0.038, -0.158, 0.006, -0.156);
    paint.bezierCurveTo(0.05, -0.154, 0.062, -0.116, 0.049, -0.064);
    paint.bezierCurveTo(0.047, -0.088, 0.042, -0.1, 0.032, -0.106);
    paint.bezierCurveTo(0.008, -0.098, -0.016, -0.1, -0.034, -0.114);
    paint.bezierCurveTo(-0.042, -0.1, -0.046, -0.086, -0.049, -0.066);
  });
}

/** Parted on the side, and combed flat. */
function sideParted(paint: Paint, head: Head): void {
  hairline(paint, head);
  combedHair(paint, head, [-0.028, -0.146], () => {
    paint.moveTo(-0.049, -0.07);
    paint.bezierCurveTo(-0.06, -0.122, -0.044, -0.148, -0.012, -0.15);
    paint.bezierCurveTo(0.046, -0.158, 0.062, -0.118, 0.049, -0.07);
    paint.bezierCurveTo(0.048, -0.09, 0.046, -0.098, 0.04, -0.104);
    paint.bezierCurveTo(0.016, -0.106, -0.012, -0.112, -0.03, -0.126);
    paint.bezierCurveTo(-0.038, -0.11, -0.046, -0.094, -0.049, -0.07);
  });
  paint.strokeStyle = css(mix(head.skin, head.hair, 0.45), 0.9);
  paint.lineWidth = 0.0025;
  paint.beginPath();
  paint.moveTo(-0.03, -0.126);
  paint.quadraticCurveTo(-0.026, -0.14, -0.016, -0.149);
  paint.stroke();
}

function curly(paint: Paint, head: Head): void {
  hairline(paint, head);
  curlyHair(paint, head, CURLS);
}

/** Pulled back into a knot on the crown. */
function bun(paint: Paint, head: Head): void {
  curlyHair(paint, head, [[0.006, -0.164, 0.022]]);
  hairline(paint, head);
  combedHair(paint, head, [0.004, -0.148], () => {
    paint.moveTo(-0.049, -0.07);
    paint.bezierCurveTo(-0.058, -0.126, -0.036, -0.15, 0.004, -0.149);
    paint.bezierCurveTo(0.042, -0.149, 0.058, -0.122, 0.049, -0.07);
    paint.bezierCurveTo(0.041, -0.1, 0.028, -0.121, 0, -0.123);
    paint.bezierCurveTo(-0.028, -0.121, -0.041, -0.1, -0.049, -0.07);
  });
}

/** Combed back from a high forehead. */
function sweptBack(paint: Paint, head: Head): void {
  hairline(paint, head);
  combedHair(paint, head, [0, -0.118], () => {
    paint.moveTo(-0.05, -0.062);
    paint.bezierCurveTo(-0.066, -0.122, -0.046, -0.158, -0.002, -0.16);
    paint.bezierCurveTo(0.046, -0.16, 0.066, -0.12, 0.05, -0.062);
    paint.bezierCurveTo(0.041, -0.088, 0.036, -0.11, 0.026, -0.12);
    paint.quadraticCurveTo(0.012, -0.118, 0.002, -0.112);
    paint.quadraticCurveTo(-0.014, -0.12, -0.03, -0.12);
    paint.bezierCurveTo(-0.037, -0.11, -0.041, -0.088, -0.05, -0.062);
  });
  paint.strokeStyle = css(mix(head.hair, [60, 52, 62], 0.5), 0.6);
  paint.lineWidth = 0.0024;
  paint.beginPath();
  for (const strand of [-0.026, -0.012, 0.004, 0.019, 0.032]) {
    paint.moveTo(strand, -0.121);
    paint.quadraticCurveTo(strand * 1.25, -0.142, strand * 0.9 + 0.006, -0.156);
  }
  paint.stroke();
}

function turban(paint: Paint, { hair }: Head, cloth: Cloth): void {
  paint.fillStyle = css(hair, 1);
  paint.beginPath();
  paint.ellipse(0, -0.112, 0.046, 0.04, 0, Math.PI, FULL_TURN);
  paint.fill();
  paint.fillStyle = drape(paint, cloth);
  paint.beginPath();
  paint.ellipse(0, -0.106, 0.061, 0.031, 0, Math.PI, FULL_TURN);
  paint.ellipse(0, -0.104, 0.061, 0.014, 0, 0, Math.PI);
  paint.fill();
  inside(paint, () =>
    fold(paint, cloth.shadow, 0.0036, 1, () => {
      for (const height of [0.008, 0.017, 0.025]) {
        paint.moveTo(-0.062, -0.104 - height * 0.4);
        paint.quadraticCurveTo(0, -0.098 - height * 1.7, 0.062, -0.104 - height * 0.4);
      }
    }),
  );
}

export const MAN_HAIR = { short, sideParted, curly, bun, sweptBack, turban } satisfies Record<string, DrawManHair>;

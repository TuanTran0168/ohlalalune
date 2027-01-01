import { css, mix } from "@/stage/drawing/color";
import { FULL_TURN } from "@/stage/drawing/numbers";

import type { DrawOnFace } from "./face";
import { inside, soft } from "./modelling";

const BEARD_STRANDS = 34;
const EYE = { x: 0.0205, y: -0.0675 } as const;

/** Thin wire around both eyes. */
export const drawRoundGlasses: DrawOnFace = (paint, { light }) => {
  paint.fillStyle = css(light, 0.1);
  paint.strokeStyle = "#3a2a24";
  paint.lineWidth = 0.0032;
  paint.beginPath();
  for (const side of [-1, 1]) {
    paint.moveTo(side * EYE.x + 0.0165, EYE.y);
    paint.arc(side * EYE.x, EYE.y, 0.0165, 0, FULL_TURN);
  }
  paint.fill();
  paint.moveTo(-0.0055, EYE.y - 0.002);
  paint.quadraticCurveTo(0, EYE.y - 0.006, 0.0055, EYE.y - 0.002);
  for (const side of [-1, 1]) {
    paint.moveTo(side * 0.0385, EYE.y - 0.002);
    paint.lineTo(side * 0.047, EYE.y - 0.006);
  }
  paint.stroke();
};

/** From ear to ear, kept short. */
export const drawFullBeard: DrawOnFace = (paint, { hair, skin }) => {
  paint.fillStyle = css(mix(hair, skin, 0.3), 0.85);
  paint.beginPath();
  paint.moveTo(-0.047, -0.07);
  paint.bezierCurveTo(-0.048, -0.03, -0.034, 0.003, 0, 0.004);
  paint.bezierCurveTo(0.034, 0.003, 0.048, -0.03, 0.047, -0.07);
  paint.bezierCurveTo(0.042, -0.05, 0.034, -0.041, 0.018, -0.044);
  paint.quadraticCurveTo(0, -0.049, -0.018, -0.044);
  paint.bezierCurveTo(-0.034, -0.041, -0.042, -0.05, -0.047, -0.07);
  paint.fill();
  inside(paint, () => {
    soft(paint, -0.014, -0.012, 0.02, 0.014, mix(hair, skin, 0.6), 0.5);
    paint.strokeStyle = css(hair, 0.7);
    paint.lineWidth = 0.0011;
    paint.beginPath();
    for (let strand = 0; strand < BEARD_STRANDS; strand += 1) {
      const across = (strand / (BEARD_STRANDS - 1)) * 2 - 1;
      const top = -0.047 - across * across * 0.022;
      for (const row of [0, 0.014, 0.028]) {
        paint.moveTo(across * 0.046, top + row);
        paint.lineTo(across * 0.043 + 0.0012 * ((strand % 3) - 1), top + row + 0.012);
      }
    }
    paint.stroke();
  });
};

/** A moustache and a small beard on the chin. */
export const drawGoatee: DrawOnFace = (paint, { hair, skin }) => {
  paint.fillStyle = css(mix(hair, skin, 0.2), 0.8);
  paint.beginPath();
  paint.moveTo(-0.018, -0.036);
  paint.quadraticCurveTo(-0.008, -0.046, 0, -0.042);
  paint.quadraticCurveTo(0.008, -0.046, 0.018, -0.036);
  paint.quadraticCurveTo(0.008, -0.039, 0, -0.037);
  paint.quadraticCurveTo(-0.008, -0.039, -0.018, -0.036);
  paint.moveTo(0.01, -0.018);
  paint.bezierCurveTo(0.012, -0.004, 0.006, 0.003, 0, 0.003);
  paint.bezierCurveTo(-0.006, 0.003, -0.012, -0.004, -0.01, -0.018);
  paint.quadraticCurveTo(0, -0.014, 0.01, -0.018);
  paint.fill();
};

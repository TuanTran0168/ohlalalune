import { css, mix } from "@/stage/drawing/color";
import { FULL_TURN } from "@/stage/drawing/numbers";

import type { DrawOnFace } from "./singerParts";

const EYE = { x: 0.022, y: -0.068 } as const;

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
  paint.fillStyle = css(mix(hair, skin, 0.22), 0.92);
  paint.beginPath();
  paint.moveTo(-0.047, -0.07);
  paint.bezierCurveTo(-0.048, -0.03, -0.034, 0.003, 0, 0.004);
  paint.bezierCurveTo(0.034, 0.003, 0.048, -0.03, 0.047, -0.07);
  paint.bezierCurveTo(0.042, -0.05, 0.034, -0.041, 0.018, -0.044);
  paint.quadraticCurveTo(0, -0.049, -0.018, -0.044);
  paint.bezierCurveTo(-0.034, -0.041, -0.042, -0.05, -0.047, -0.07);
  paint.fill();
};

/** A moustache and a small beard on the chin. */
export const drawGoatee: DrawOnFace = (paint, { hair, skin }) => {
  paint.fillStyle = css(mix(hair, skin, 0.15), 0.92);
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

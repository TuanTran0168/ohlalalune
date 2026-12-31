import { css, mix } from "@/stage/drawing/color";
import { FULL_TURN } from "@/stage/drawing/numbers";

import type { Costume } from "./costumes";
import { drape, drawArms, drawFace, HAIR, NECK_HEIGHT, type Posture, underLight } from "./singerParts";

const EMBROIDERY = [
  [-0.045, -0.2, 0.014],
  [-0.02, -0.25, 0.011],
  [-0.052, -0.29, 0.009],
  [-0.02, -0.15, 0.012],
  [0.045, -0.72, 0.011],
  [0.06, -0.69, 0.008],
] as const;

/** Long hair, and an ao dai or a gown that reaches the floor. */
export function drawWoman(paint: CanvasRenderingContext2D, posture: Posture, costume: Costume): void {
  const { headTilt, step, sway } = posture;
  const cloth = underLight(costume, posture.light);
  const { bright, shadow } = cloth;
  const hem = sway * 1.7 + step * 0.012;
  if (!costume.isFormal) {
    // Trousers and shoes.
    paint.fillStyle = css(mix(shadow, bright, 0.3), 1);
    paint.beginPath();
    paint.moveTo(-0.07, -0.5);
    paint.bezierCurveTo(-0.1, -0.3, -0.115 + step * 0.02, -0.14, -0.12 + step * 0.03, 0);
    paint.lineTo(-0.012 + step * 0.02, 0);
    paint.lineTo(0, -0.36);
    paint.lineTo(0.02 - step * 0.02, 0);
    paint.lineTo(0.115 - step * 0.03, 0);
    paint.bezierCurveTo(0.115, -0.14, 0.1, -0.3, 0.07, -0.5);
    paint.closePath();
    paint.fill();
  }
  // Rear panel.
  paint.fillStyle = css(shadow, 1);
  paint.beginPath();
  paint.moveTo(-0.076, -0.54);
  paint.bezierCurveTo(-0.12, -0.34, -0.16 + hem, -0.18, -0.15 + hem * 1.5, -0.05);
  paint.lineTo(0.13 + hem, -0.05);
  paint.bezierCurveTo(0.12, -0.2, 0.1, -0.36, 0.076, -0.54);
  paint.closePath();
  paint.fill();
  // Long hair falls behind the shoulders.
  paint.save();
  paint.translate(sway * 0.5, NECK_HEIGHT);
  paint.rotate(headTilt);
  paint.fillStyle = HAIR;
  paint.beginPath();
  paint.moveTo(-0.062, -0.07);
  paint.bezierCurveTo(-0.075, -0.15, 0.075, -0.15, 0.062, -0.07);
  paint.bezierCurveTo(0.075, 0.02, 0.085, 0.09, 0.075, 0.19);
  paint.quadraticCurveTo(0.05, 0.16, 0.035, 0.05);
  paint.lineTo(-0.035, 0.05);
  paint.quadraticCurveTo(-0.05, 0.08, -0.06, 0.1);
  paint.closePath();
  paint.fill();
  paint.restore();
  // Torso and front panel.
  paint.save();
  paint.translate(sway * 0.5, 0);
  paint.fillStyle = drape(paint, cloth);
  paint.beginPath();
  paint.moveTo(-0.03, -0.835);
  paint.bezierCurveTo(-0.05, -0.81, -0.09, -0.805, -0.1, -0.775);
  paint.bezierCurveTo(-0.092, -0.7, -0.06, -0.66, -0.056, -0.6);
  paint.bezierCurveTo(-0.062, -0.55, -0.08, -0.52, -0.08, -0.48);
  paint.bezierCurveTo(-0.09, -0.3, -0.095 + hem, -0.16, -0.1 + hem * 1.3, -0.035);
  paint.quadraticCurveTo(hem, -0.015, 0.085 + hem * 1.3, -0.04);
  paint.bezierCurveTo(0.09 + hem, -0.18, 0.086, -0.32, 0.08, -0.48);
  paint.bezierCurveTo(0.08, -0.52, 0.062, -0.55, 0.056, -0.6);
  paint.bezierCurveTo(0.06, -0.66, 0.092, -0.7, 0.1, -0.775);
  paint.bezierCurveTo(0.09, -0.805, 0.05, -0.81, 0.03, -0.835);
  paint.closePath();
  paint.fill();
  paint.strokeStyle = css(shadow, 0.5);
  paint.lineWidth = 0.006;
  paint.beginPath();
  paint.moveTo(0.02, -0.56);
  paint.bezierCurveTo(0.035, -0.38, 0.03 + hem, -0.2, 0.035 + hem, -0.05);
  paint.moveTo(-0.03, -0.5);
  paint.bezierCurveTo(-0.03, -0.34, -0.045 + hem, -0.2, -0.05 + hem, -0.05);
  paint.stroke();
  // Embroidered flowers.
  paint.fillStyle = css(posture.flower, 0.9);
  for (const [flowerX, flowerY, radius] of EMBROIDERY) {
    paint.beginPath();
    paint.arc(flowerX + hem * 0.7, flowerY, radius, 0, FULL_TURN);
    paint.fill();
  }

  paint.save();
  paint.translate(0, NECK_HEIGHT);
  paint.rotate(headTilt);
  drawFace(paint, posture, shadow, { jaw: 0.02, lips: "#a02438", neck: 0.02 });
  paint.fillStyle = HAIR;
  paint.beginPath();
  paint.moveTo(-0.052, -0.06);
  paint.bezierCurveTo(-0.06, -0.15, 0.06, -0.15, 0.054, -0.055);
  paint.bezierCurveTo(0.045, -0.09, 0.02, -0.108, -0.012, -0.108);
  paint.bezierCurveTo(-0.03, -0.1, -0.045, -0.085, -0.052, -0.06);
  paint.fill();
  paint.restore();
  drawArms(paint, posture, cloth, { shoulder: 0.085, width: 0.04 });
  paint.restore();
}

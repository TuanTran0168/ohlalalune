/** What a musician wears from the hips to the collar. */
import type { Paint } from "@/stage/drawing/brush";
import { css, mix } from "@/stage/drawing/color";
import type { Point } from "@/stage/drawing/numbers";
import { fold, inside, soft } from "@/stage/performers/modelling";

import { type BandColors, type Material, underLamps } from "./light";
import { type Body, type Musician, type Playing, sleeveOf, topOf } from "./playing";

/** Half of the opening of the collar, as a share of half the shoulders. */
const COLLAR = 0.28;
/** How much of the shirt a waistcoat leaves free at the shoulder. */
const ARMHOLE = 0.26;

export function drawTorso(playing: Playing, body: Body, musician: Musician): void {
  const { colors, nod, paint } = playing;
  const { half, hips, shoulders } = body;
  const [hipX, hipY] = hips;
  const top = topOf(body, nod);
  const [, shoulderY] = shoulders;
  const { outfit } = musician;
  const { jacket, linen } = colors;
  const cloth = sleeveOf(colors, musician);
  fillCloth(paint, body, top, cloth, 0);
  if (outfit === "waistcoat") fillCloth(paint, body, top, jacket, half * ARMHOLE);
  const middle = (top + hipX) / 2;
  if (outfit === "tee") {
    paint.strokeStyle = css(mix(cloth.shade, cloth.bright, 0.25));
    paint.lineWidth = 0.007;
    paint.beginPath();
    paint.moveTo(top - half * COLLAR, shoulderY - 0.03);
    paint.quadraticCurveTo(top, shoulderY + 0.012, top + half * COLLAR, shoulderY - 0.03);
    paint.stroke();
    return;
  }
  if (outfit === "shirt") {
    drawOpenCollar(paint, colors, musician, [top, shoulderY], half);
    fold(paint, cloth.shade, 0.004, 0.9, () => {
      paint.moveTo(top, shoulderY + 0.06);
      paint.lineTo(hipX, hipY);
    });
    drawCollar(paint, cloth, [top, shoulderY], half);
    return;
  }
  // The shirt in the opening, and the edges of the cloth around it.
  paint.fillStyle = css(mix(linen.shade, linen.bright, 0.8));
  paint.beginPath();
  paint.moveTo(top - half * COLLAR, shoulderY - 0.028);
  paint.quadraticCurveTo(top, shoulderY - 0.002, top + half * COLLAR, shoulderY - 0.028);
  paint.lineTo(middle, shoulderY + 0.14);
  paint.closePath();
  paint.fill();
  paint.fillStyle = css(mix(jacket.shade, jacket.bright, 0.7));
  for (const side of [-1, 1]) {
    paint.beginPath();
    paint.moveTo(top + side * half * COLLAR, shoulderY - 0.032);
    paint.lineTo(top + side * half * 0.56, shoulderY + 0.045);
    paint.lineTo(middle, shoulderY + 0.145);
    paint.closePath();
    paint.fill();
  }
  drawCollar(paint, linen, [top, shoulderY], half);
  if (outfit === "jacket") drawBowTie(paint, colors, [top, shoulderY]);
}

/** The outline of somebody from the hips to the neck. `armhole` is cut away at the shoulders only. */
function fillCloth(
  paint: Paint,
  { half, hips: [hipX, hipY], shoulders: [, shoulderY] }: Body,
  top: number,
  { bright, shade }: Material,
  armhole: number,
): void {
  const waist = (shoulderY + hipY) / 2 + 0.05;
  const side = (direction: 1 | -1) => ({
    hip: hipX + direction * half * 0.8,
    waist: (hipX + top) / 2 + direction * half * 0.78,
    chest: top + direction * (half * 0.98 - armhole * 0.5),
    shoulder: top + direction * (half - armhole),
  });
  const [left, right] = [side(-1), side(1)];
  paint.beginPath();
  paint.moveTo(left.hip, hipY);
  paint.bezierCurveTo(left.hip, hipY - 0.05, left.waist, waist + 0.03, left.waist, waist);
  paint.bezierCurveTo(left.waist, waist - 0.05, left.chest, shoulderY + 0.12, left.shoulder, shoulderY + 0.026);
  paint.bezierCurveTo(
    left.shoulder + half * 0.02,
    shoulderY - 0.004,
    top - half * 0.6,
    shoulderY - 0.016,
    top - half * COLLAR,
    shoulderY - 0.034,
  );
  paint.quadraticCurveTo(top, shoulderY + 0.002, top + half * COLLAR, shoulderY - 0.034);
  paint.bezierCurveTo(
    top + half * 0.6,
    shoulderY - 0.016,
    right.shoulder - half * 0.02,
    shoulderY - 0.004,
    right.shoulder,
    shoulderY + 0.026,
  );
  paint.bezierCurveTo(right.chest, shoulderY + 0.12, right.waist, waist - 0.05, right.waist, waist);
  paint.bezierCurveTo(right.waist, waist + 0.03, right.hip, hipY - 0.05, right.hip, hipY);
  paint.closePath();
  const round = paint.createLinearGradient(top - half, 0, top + half, 0);
  round.addColorStop(0, css(mix(shade, bright, 0.5)));
  round.addColorStop(0.34, css(bright));
  round.addColorStop(0.68, css(mix(shade, bright, 0.5)));
  round.addColorStop(1, css(shade));
  paint.fillStyle = round;
  paint.fill();
  inside(paint, () => {
    soft(paint, hipX, hipY, half * 1.2, 0.08, shade, 0.7);
    fold(paint, shade, 0.005, 0.6, () => {
      paint.moveTo(hipX - half * 0.6, waist + 0.03);
      paint.quadraticCurveTo(hipX, waist + 0.06, hipX + half * 0.5, waist + 0.015);
      for (const direction of [-1, 1]) {
        paint.moveTo(top + direction * half * 0.84, shoulderY + 0.1);
        paint.quadraticCurveTo(top + direction * half * 0.6, shoulderY + 0.13, top + direction * half * 0.36, shoulderY + 0.128);
      }
    });
  });
}

/** Two buttons open. */
function drawOpenCollar(paint: Paint, colors: BandColors, { skin, skinShade }: Musician, [x, y]: Point, half: number): void {
  paint.fillStyle = css(underLamps(colors, mix(skin, skinShade, 0.25), 0.16));
  paint.beginPath();
  paint.moveTo(x - half * COLLAR, y - 0.036);
  paint.quadraticCurveTo(x, y - 0.01, x + half * COLLAR, y - 0.036);
  paint.lineTo(x, y + 0.066);
  paint.closePath();
  paint.fill();
}

/** The two wings of a collar, folded down around the neck. */
function drawCollar(paint: Paint, { bright, shade }: Material, [x, y]: Point, half: number): void {
  for (const side of [-1, 1]) {
    paint.fillStyle = css(mix(shade, bright, side < 0 ? 1 : 0.82));
    paint.beginPath();
    paint.moveTo(x + side * half * (COLLAR - 0.03), y - 0.044);
    paint.quadraticCurveTo(x + side * half * 0.16, y - 0.016, x + side * 0.001, y - 0.009);
    paint.lineTo(x + side * half * 0.2, y + 0.018);
    paint.lineTo(x + side * half * (COLLAR + 0.12), y - 0.02);
    paint.closePath();
    paint.fill();
    paint.strokeStyle = css(shade, 0.7);
    paint.lineWidth = 0.0014;
    paint.stroke();
  }
}

function drawBowTie(paint: Paint, { black }: BandColors, [x, y]: Point): void {
  paint.fillStyle = black;
  paint.beginPath();
  for (const side of [-1, 1]) {
    paint.moveTo(x, y - 0.006);
    paint.lineTo(x + side * 0.024, y - 0.019);
    paint.lineTo(x + side * 0.024, y + 0.008);
    paint.closePath();
  }
  paint.fill();
}

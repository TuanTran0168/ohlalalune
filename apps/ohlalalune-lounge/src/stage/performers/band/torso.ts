/** What a musician wears from the hips to the collar. */
import type { Paint } from "@/stage/drawing/brush";
import { css, mix, WHITE } from "@/stage/drawing/color";
import { FULL_TURN, type Point } from "@/stage/drawing/numbers";
import { fold, inside, soft } from "@/stage/performers/modelling";

import { type BandColors, clothOf, type Material, underLamps } from "./light";
import { type Body, type Musician, type Outfit, type Playing, sleeveOf, topOf } from "./playing";

/** Half of the opening of the collar, as a share of half the shoulders. */
const COLLAR = 0.28;
/** How much of the shirt a waistcoat leaves free at the shoulder. */
const ARMHOLE = 0.26;
/** From the hips to the hem of an ao dai, and half of its width there. */
const PANEL = { length: 0.27, half: 0.092 } as const;

/** One way to be dressed: what lies over the cloth of the body. */
type Dress = (playing: Playing, body: Body, musician: Musician) => void;

const DRESSES: Record<Outfit, Dress> = {
  jacket: drawJacket,
  waistcoat: drawJacket,
  shirt: drawShirt,
  tee: drawNeckband,
  turtleneck: drawTurtleneck,
  open_jacket: drawOpenJacket,
  sleeveless: drawSleeveless,
  ao_dai: drawAoDai,
};

export function drawTorso(playing: Playing, body: Body, musician: Musician): void {
  const { colors, isStanding, nod, paint } = playing;
  const cloth = sleeveOf(colors, musician);
  fillCloth(paint, body, topOf(body, nod), cloth, 0);
  if (musician.outfit === "ao_dai" && isStanding) drawPanel(playing, body, cloth);
  DRESSES[musician.outfit](playing, body, musician);
}

/** A shirt in the opening, and the edges of the cloth around it. */
function drawJacket({ colors, nod, paint }: Playing, body: Body, { outfit, top: color }: Musician): void {
  const { half, hips, shoulders } = body;
  const top = topOf(body, nod);
  const [, shoulderY] = shoulders;
  const { linen } = colors;
  const jacket = color ? clothOf(colors, color) : colors.jacket;
  if (outfit === "waistcoat") fillCloth(paint, body, top, jacket, half * ARMHOLE);
  const middle = (top + hips[0]) / 2;
  paint.fillStyle = css(mix(linen.shade, linen.bright, 0.8));
  paint.beginPath();
  paint.moveTo(top - half * COLLAR, shoulderY - 0.028);
  paint.quadraticCurveTo(top, shoulderY - 0.002, top + half * COLLAR, shoulderY - 0.028);
  paint.lineTo(middle, shoulderY + 0.14);
  paint.closePath();
  paint.fill();
  // The lapels of a coloured jacket are black satin.
  const lapel = color ? colors.jacket : jacket;
  paint.fillStyle = css(mix(lapel.shade, lapel.bright, 0.7));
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

function drawShirt({ colors, nod, paint }: Playing, body: Body, musician: Musician): void {
  const { half, hips, shoulders } = body;
  const at: Point = [topOf(body, nod), shoulders[1]];
  const cloth = sleeveOf(colors, musician);
  drawOpenCollar(paint, colors, musician, at, half);
  fold(paint, cloth.shade, 0.004, 0.9, () => {
    paint.moveTo(at[0], at[1] + 0.06);
    paint.lineTo(...hips);
  });
  drawCollar(paint, cloth, at, half);
}

function drawNeckband({ colors, nod, paint }: Playing, body: Body, musician: Musician): void {
  const { bright, shade } = sleeveOf(colors, musician);
  const [top, y, reach] = [topOf(body, nod), body.shoulders[1], body.half * COLLAR];
  paint.strokeStyle = css(mix(shade, bright, 0.25));
  paint.lineWidth = 0.007;
  paint.beginPath();
  paint.moveTo(top - reach, y - 0.03);
  paint.quadraticCurveTo(top, y + 0.012, top + reach, y - 0.03);
  paint.stroke();
}

/** Knitted, and folded over once around the neck. */
function drawTurtleneck({ colors, nod, paint }: Playing, body: Body, musician: Musician): void {
  const { bright, shade } = sleeveOf(colors, musician);
  const [top, y, reach] = [topOf(body, nod), body.shoulders[1], body.half * COLLAR];
  paint.fillStyle = css(mix(shade, bright, 0.85));
  paint.beginPath();
  paint.roundRect(top - reach - 0.002, y - 0.052, reach * 2 + 0.004, 0.034, 0.011);
  paint.fill();
  fold(paint, shade, 0.003, 0.8, () => {
    paint.moveTo(top - reach, y - 0.02);
    paint.quadraticCurveTo(top, y - 0.01, top + reach, y - 0.02);
  });
}

/** Leather or denim, open over a tee. */
function drawOpenJacket(playing: Playing, body: Body, musician: Musician): void {
  const { colors, nod, paint } = playing;
  const { half, hips, shoulders } = body;
  const [top, y] = [topOf(body, nod), shoulders[1]];
  const { bright, shade } = sleeveOf(colors, musician);
  const { linen } = colors;
  paint.fillStyle = css(mix(linen.shade, linen.bright, 0.72));
  paint.beginPath();
  paint.moveTo(top - half * COLLAR, y - 0.034);
  paint.quadraticCurveTo(top, y + 0.002, top + half * COLLAR, y - 0.034);
  paint.lineTo(hips[0] + half * 0.34, hips[1]);
  paint.lineTo(hips[0] - half * 0.34, hips[1]);
  paint.closePath();
  paint.fill();
  inside(paint, () => soft(paint, top, y + 0.02, half * 0.5, 0.06, linen.shade, 0.5));
  for (const side of [-1, 1]) {
    // The zip, and a wide collar over it.
    paint.strokeStyle = colors.chrome;
    paint.lineWidth = 0.0024;
    paint.beginPath();
    paint.moveTo(top + side * half * 0.36, y + 0.05);
    paint.lineTo(hips[0] + side * half * 0.35, hips[1]);
    paint.stroke();
    paint.fillStyle = css(mix(shade, bright, side < 0 ? 0.95 : 0.6));
    paint.beginPath();
    paint.moveTo(top + side * half * (COLLAR - 0.04), y - 0.046);
    paint.lineTo(top + side * half * 0.66, y + 0.012);
    paint.lineTo(top + side * half * 0.5, y + 0.03);
    paint.lineTo(top + side * half * 0.4, y + 0.08);
    paint.quadraticCurveTo(top + side * half * 0.26, y + 0.02, top + side * half * (COLLAR - 0.04), y - 0.046);
    paint.fill();
    paint.strokeStyle = css(shade, 0.8);
    paint.lineWidth = 0.0014;
    paint.stroke();
  }
}

/** Satin, with a round neckline and bare arms. */
function drawSleeveless({ colors, nod, paint }: Playing, body: Body, musician: Musician): void {
  const top = topOf(body, nod);
  const { half, shoulders } = body;
  const skin = {
    bright: underLamps(colors, musician.skin, 0.2),
    shade: underLamps(colors, musician.skinShade, 0.14),
  };
  const y = shoulders[1];
  paint.fillStyle = css(mix(skin.shade, skin.bright, 0.9));
  for (const side of [-1, 1]) {
    paint.beginPath();
    paint.moveTo(top + side * half * 0.72, y - 0.02);
    paint.lineTo(top + side * half * 1.02, y + 0.01);
    paint.lineTo(top + side * half * 1.02, y + 0.09);
    paint.quadraticCurveTo(top + side * half * 0.72, y + 0.07, top + side * half * 0.72, y - 0.02);
    paint.fill();
  }
  paint.beginPath();
  paint.moveTo(top - half * 0.5, y - 0.03);
  paint.quadraticCurveTo(top - half * 0.34, y + 0.05, top, y + 0.05);
  paint.quadraticCurveTo(top + half * 0.34, y + 0.05, top + half * 0.5, y - 0.03);
  paint.quadraticCurveTo(top, y - 0.046, top - half * 0.5, y - 0.03);
  paint.fill();
  const { bright } = sleeveOf(colors, musician);
  soft(paint, top - half * 0.3, y + 0.11, half * 0.4, 0.06, mix(bright, WHITE, 0.4), 0.3 * colors.brightness);
}

/** A collar that stands, and a flap that closes to the side. */
function drawAoDai({ colors, nod, paint }: Playing, body: Body, musician: Musician): void {
  const cloth = sleeveOf(colors, musician);
  const [top, y] = [topOf(body, nod), body.shoulders[1]];
  const { half } = body;
  fold(paint, cloth.shade, 0.0045, 1, () => {
    paint.moveTo(top + 0.006, y - 0.018);
    paint.bezierCurveTo(top + half * 0.4, y + 0.015, top + half * 0.74, y + 0.045, top + half * 0.84, y + 0.11);
  });
  paint.fillStyle = css(mix(cloth.bright, WHITE, 0.14 * colors.brightness));
  paint.beginPath();
  paint.roundRect(top - half * COLLAR, y - 0.046, half * COLLAR * 2, 0.027, 0.007);
  paint.fill();
  paint.fillStyle = colors.brass;
  paint.beginPath();
  for (const [x, down] of [
    [0.3, 0.008],
    [0.62, 0.036],
    [0.82, 0.092],
  ] as const) {
    paint.moveTo(top + half * x + 0.0042, y + down);
    paint.arc(top + half * x, y + down, 0.0042, 0, FULL_TURN);
  }
  paint.fill();
}

/** The long front of an ao dai, over the trousers of somebody who stands. */
function drawPanel({ nod, paint }: Playing, { hips: [x, y] }: Body, { bright, shade }: Material): void {
  const swing = nod * 1.4;
  const hem = y + PANEL.length;
  // It is one piece with the cloth above, so it may not begin with an edge.
  const fall = paint.createLinearGradient(0, y - 0.1, 0, y);
  fall.addColorStop(0, css(mix(shade, bright, 0.78), 0));
  fall.addColorStop(1, css(mix(shade, bright, 0.78), 1));
  paint.fillStyle = fall;
  paint.beginPath();
  paint.moveTo(x - 0.074, y - 0.1);
  paint.bezierCurveTo(x - 0.084, y + 0.06, x - PANEL.half + swing, y + 0.16, x - PANEL.half + swing, hem);
  paint.quadraticCurveTo(x + swing, hem + 0.014, x + PANEL.half + swing, hem);
  paint.bezierCurveTo(x + PANEL.half + swing, y + 0.16, x + 0.084, y + 0.06, x + 0.074, y - 0.1);
  paint.closePath();
  paint.fill();
  inside(paint, () => {
    soft(paint, x + 0.08, y + 0.14, 0.05, 0.2, shade, 0.85);
    fold(paint, shade, 0.005, 0.7, () => {
      for (const at of [-0.03, 0.028]) {
        paint.moveTo(x + at * 0.6, y);
        paint.quadraticCurveTo(x + at, y + 0.12, x + at * 1.4 + swing, hem);
      }
    });
  });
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

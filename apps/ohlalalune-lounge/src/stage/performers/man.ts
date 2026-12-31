import type { Paint } from "@/stage/drawing/brush";
import { type Color, css, mix, WHITE } from "@/stage/drawing/color";
import { FULL_TURN } from "@/stage/drawing/numbers";

import type { Costume, Cut } from "./costumes";
import {
  type Arms,
  type Cloth,
  drape,
  drawArms,
  drawFace,
  drawHairShine,
  HAIR,
  type Look,
  NECK_HEIGHT,
  type Posture,
  underLight,
} from "./singerParts";

const SHIRT: Color = [244, 238, 230];
const BOW_TIE = "#1d1418";
const SHOE = "#160e12";
const HIP = -0.46;

const LOOK: Look = { jaw: 0.032, neck: 0.025, lips: "#b5705f", brow: 0.0085, lashes: 0.0038, hasMakeUp: false };
const DENIM: Color = [66, 82, 118];

/** Short hair, and a men's ao dai with a turban, a suit with a bow tie, or an open shirt. */
export function drawMan(paint: Paint, posture: Posture, costume: Costume): void {
  const { headTilt, light, step, sway } = posture;
  const cloth = underLight(costume, light);
  const { arms, drawBody, drawHead, trousers } = OUTFITS[costume.cut];
  drawLegs(paint, step, trousers(cloth, light));
  paint.save();
  paint.translate(sway * 0.5, 0);
  drawBody(paint, posture, cloth);
  paint.save();
  paint.translate(0, NECK_HEIGHT);
  paint.rotate(headTilt);
  drawFace(paint, posture, LOOK);
  drawHead(paint, cloth, light);
  paint.restore();
  drawArms(paint, posture, cloth, arms);
  paint.restore();
}

interface Outfit {
  trousers(cloth: Cloth, light: Color): Color;
  drawBody(paint: Paint, posture: Posture, cloth: Cloth): void;
  drawHead(paint: Paint, cloth: Cloth, light: Color): void;
  arms: Arms;
}

const OUTFITS: Record<Cut, Outfit> = {
  ao_dai: {
    trousers: ({ shadow }, light) => mix(mix(SHIRT, light, 0.3), shadow, 0.25),
    drawBody: (paint, { step, sway }, cloth) => drawLongTunic(paint, cloth, sway * 1.4 + step * 0.01),
    drawHead: drawTurban,
    arms: { shoulder: 0.112, width: 0.048, sleeve: 1 },
  },
  formal: {
    trousers: ({ middle, shadow }) => mix(shadow, middle, 0.45),
    drawBody: (paint, { flower, light }, cloth) => drawSuit(paint, cloth, mix(SHIRT, light, 0.3), flower),
    drawHead: drawShortHair,
    arms: { shoulder: 0.112, width: 0.05, sleeve: 0.95 },
  },
  casual: {
    trousers: (_, light) => mix(DENIM, light, 0.12),
    drawBody: drawOpenShirt,
    drawHead: drawShortHair,
    arms: { shoulder: 0.112, width: 0.052, sleeve: 0.58 },
  },
};

function drawLegs(paint: Paint, step: number, color: Color): void {
  paint.fillStyle = css(color, 1);
  for (const side of [-1, 1]) {
    const foot = side * 0.062 - step * side * 0.028;
    paint.beginPath();
    paint.moveTo(side * 0.086, HIP - 0.04);
    paint.bezierCurveTo(side * 0.09, -0.3, foot + side * 0.034, -0.16, foot + side * 0.03, -0.012);
    paint.lineTo(foot - side * 0.026, -0.012);
    paint.bezierCurveTo(foot - side * 0.024, -0.2, side * 0.008, -0.34, -side * 0.004, HIP);
    paint.closePath();
    paint.fill();
  }
  paint.fillStyle = SHOE;
  for (const side of [-1, 1]) {
    paint.beginPath();
    paint.ellipse(side * 0.068 - step * side * 0.028, -0.008, 0.04, 0.013, 0, 0, FULL_TURN);
    paint.fill();
  }
}

/** Broad shoulders and straight sides down to `bottom`. */
function outlineBody(paint: Paint, bottom: number, flare: number, hem: number): void {
  paint.beginPath();
  paint.moveTo(-0.034, -0.838);
  paint.bezierCurveTo(-0.06, -0.815, -0.112, -0.815, -0.13, -0.775);
  paint.bezierCurveTo(-0.126, -0.7, -0.096, -0.64, -0.092, -0.58);
  paint.bezierCurveTo(-0.092, -0.5, -0.094 - flare * 0.5, bottom - 0.08, -0.092 - flare + hem, bottom);
  paint.quadraticCurveTo(hem, bottom + 0.016, 0.092 + flare + hem, bottom);
  paint.bezierCurveTo(0.094 + flare * 0.5, bottom - 0.08, 0.092, -0.5, 0.092, -0.58);
  paint.bezierCurveTo(0.096, -0.64, 0.126, -0.7, 0.13, -0.775);
  paint.bezierCurveTo(0.112, -0.815, 0.06, -0.815, 0.034, -0.838);
  paint.closePath();
}

function drawLongTunic(paint: Paint, cloth: Cloth, hem: number): void {
  outlineBody(paint, -0.21, 0.014, hem);
  paint.fillStyle = drape(paint, cloth);
  paint.fill();
  // The flap closes along the right side, and both sides are slit from the hip.
  paint.strokeStyle = css(cloth.shadow, 0.6);
  paint.lineWidth = 0.006;
  paint.beginPath();
  paint.moveTo(0.012, -0.83);
  paint.bezierCurveTo(0.05, -0.79, 0.085, -0.76, 0.094, -0.7);
  paint.moveTo(-0.074, HIP);
  paint.lineTo(-0.078 + hem, -0.22);
  paint.moveTo(0.074, HIP);
  paint.lineTo(0.078 + hem, -0.22);
  paint.stroke();
  paint.fillStyle = css(mix(cloth.bright, cloth.shadow, 0.2), 1);
  paint.fillRect(-0.032, -0.856, 0.064, 0.026);
  paint.fillStyle = css(cloth.shadow, 0.8);
  for (const [x, y] of [
    [0.03, -0.812],
    [0.068, -0.776],
    [0.092, -0.714],
  ] as const) {
    paint.beginPath();
    paint.arc(x, y, 0.0065, 0, FULL_TURN);
    paint.fill();
  }
}

function drawSuit(paint: Paint, cloth: Cloth, shirt: Color, flower: Color): void {
  outlineBody(paint, HIP + 0.03, 0.006, 0);
  paint.fillStyle = drape(paint, cloth);
  paint.fill();
  paint.fillStyle = css(shirt, 1);
  paint.beginPath();
  paint.moveTo(-0.034, -0.838);
  paint.lineTo(0.034, -0.838);
  paint.lineTo(0.004, -0.625);
  paint.lineTo(-0.004, -0.625);
  paint.closePath();
  paint.fill();
  // Lapels.
  paint.fillStyle = css(mix(cloth.shadow, cloth.middle, 0.3), 1);
  for (const side of [-1, 1]) {
    paint.beginPath();
    paint.moveTo(side * 0.034, -0.84);
    paint.lineTo(side * 0.068, -0.76);
    paint.lineTo(side * 0.052, -0.742);
    paint.lineTo(side * 0.062, -0.728);
    paint.lineTo(side * 0.003, -0.62);
    paint.closePath();
    paint.fill();
  }
  paint.strokeStyle = css(cloth.shadow, 0.7);
  paint.lineWidth = 0.006;
  paint.beginPath();
  paint.moveTo(0.003, -0.62);
  paint.lineTo(0.008, HIP + 0.03);
  paint.stroke();
  paint.fillStyle = BOW_TIE;
  paint.beginPath();
  paint.moveTo(0, -0.822);
  paint.lineTo(-0.028, -0.838);
  paint.lineTo(-0.028, -0.804);
  paint.lineTo(0.028, -0.838);
  paint.lineTo(0.028, -0.804);
  paint.closePath();
  paint.fill();
  // A flower in the buttonhole.
  paint.fillStyle = css(flower, 0.95);
  paint.beginPath();
  paint.arc(-0.078, -0.722, 0.013, 0, FULL_TURN);
  paint.fill();
}

/** Two buttons open, and tucked into the trousers. */
function drawOpenShirt(paint: Paint, { skin, skinShade }: Posture, cloth: Cloth): void {
  outlineBody(paint, HIP - 0.01, -0.006, 0);
  paint.fillStyle = drape(paint, cloth);
  paint.fill();
  paint.fillStyle = css(mix(skin, skinShade, 0.25), 1);
  paint.beginPath();
  paint.moveTo(-0.03, -0.842);
  paint.lineTo(0.03, -0.842);
  paint.lineTo(0, -0.735);
  paint.closePath();
  paint.fill();
  // The collar lies open on both sides.
  paint.fillStyle = css(mix(cloth.bright, WHITE, 0.2), 1);
  for (const side of [-1, 1]) {
    paint.beginPath();
    paint.moveTo(side * 0.032, -0.846);
    paint.lineTo(side * 0.066, -0.79);
    paint.lineTo(side * 0.036, -0.772);
    paint.lineTo(side * 0.006, -0.745);
    paint.closePath();
    paint.fill();
  }
  paint.strokeStyle = css(cloth.shadow, 0.5);
  paint.lineWidth = 0.004;
  paint.beginPath();
  paint.moveTo(0.001, -0.735);
  paint.lineTo(0.003, HIP - 0.01);
  paint.moveTo(-0.07, -0.66);
  paint.quadraticCurveTo(-0.055, -0.58, -0.062, -0.49);
  paint.moveTo(0.07, -0.66);
  paint.quadraticCurveTo(0.055, -0.58, 0.062, -0.49);
  paint.stroke();
  paint.fillStyle = "#6b4028";
  paint.fillRect(-0.088, HIP - 0.012, 0.176, 0.02);
  paint.fillStyle = "#e3c07a";
  paint.fillRect(-0.013, HIP - 0.012, 0.026, 0.02);
}

function drawShortHair(paint: Paint, _: Cloth, light: Color): void {
  paint.fillStyle = HAIR;
  paint.beginPath();
  paint.moveTo(-0.049, -0.066);
  paint.bezierCurveTo(-0.066, -0.13, -0.038, -0.158, 0.006, -0.156);
  paint.bezierCurveTo(0.05, -0.154, 0.062, -0.116, 0.049, -0.064);
  paint.bezierCurveTo(0.047, -0.088, 0.042, -0.1, 0.032, -0.106);
  paint.bezierCurveTo(0.008, -0.098, -0.016, -0.1, -0.034, -0.114);
  paint.bezierCurveTo(-0.042, -0.1, -0.046, -0.086, -0.049, -0.066);
  paint.fill();
  drawHairShine(paint, light, -0.138, 0.03);
}

function drawTurban(paint: Paint, cloth: Cloth): void {
  paint.fillStyle = HAIR;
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

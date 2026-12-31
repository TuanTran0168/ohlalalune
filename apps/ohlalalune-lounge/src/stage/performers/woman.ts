import type { Paint } from "@/stage/drawing/brush";
import { type Color, css, mix, WHITE } from "@/stage/drawing/color";
import { FULL_TURN } from "@/stage/drawing/numbers";

import type { Costume, Cut } from "./costumes";
import {
  type Arms,
  type Cloth,
  drape,
  drawArms,
  drawBlossom,
  drawFace,
  drawHairShine,
  HAIR,
  type Look,
  NECK_HEIGHT,
  type Posture,
  skinTone,
  underLight,
} from "./singerParts";

const LOOK: Look = { jaw: 0.018, neck: 0.019, lips: "#b3263f", brow: 0.0045, lashes: 0.0065, hasMakeUp: true };
const EMBROIDERY = [
  [-0.045, -0.2, 0.014],
  [-0.02, -0.25, 0.012],
  [-0.052, -0.29, 0.01],
  [-0.02, -0.15, 0.013],
  [0.045, -0.72, 0.012],
  [0.06, -0.69, 0.009],
] as const;
const SEQUINS = 46;
const GOLDEN_ANGLE = 2.4;

/** What a cut of clothes looks like behind and in front of the hair. */
interface Outfit {
  drawBehind(paint: Paint, posture: Posture, cloth: Cloth, hem: number): void;
  drawFront(paint: Paint, posture: Posture, cloth: Cloth, hem: number): void;
  arms: Arms;
  hair: "straight" | "swept" | "wavy";
}

const OUTFITS: Record<Cut, Outfit> = {
  ao_dai: { drawBehind: drawTrousers, drawFront: drawAoDai, arms: { shoulder: 0.085, width: 0.04, sleeve: 1 }, hair: "straight" },
  formal: { drawBehind: drawTrain, drawFront: drawGown, arms: { shoulder: 0.082, width: 0.04, sleeve: 0 }, hair: "swept" },
  casual: { drawBehind: drawSandals, drawFront: drawBlouse, arms: { shoulder: 0.088, width: 0.05, sleeve: 0.56 }, hair: "wavy" },
};

export function drawWoman(paint: Paint, posture: Posture, costume: Costume): void {
  const { headTilt, step, sway } = posture;
  const cloth = underLight(costume, posture.light);
  const { arms, drawBehind, drawFront, hair } = OUTFITS[costume.cut];
  const hem = sway * 1.7 + step * 0.012;
  drawBehind(paint, posture, cloth, hem);
  const atHead = (draw: () => void) => {
    paint.save();
    paint.translate(0, NECK_HEIGHT);
    paint.rotate(headTilt);
    draw();
    paint.restore();
  };
  paint.save();
  paint.translate(sway * 0.5, 0);
  atHead(() => HAIR_BEHIND[hair](paint));
  drawFront(paint, posture, cloth, hem);
  atHead(() => {
    drawFace(paint, posture, LOOK);
    HAIR_IN_FRONT[hair](paint, posture);
  });
  drawArms(paint, posture, cloth, arms);
  paint.restore();
}

const HAIR_BEHIND: Record<Outfit["hair"], (paint: Paint) => void> = {
  straight(paint) {
    paint.fillStyle = HAIR;
    paint.beginPath();
    paint.moveTo(-0.06, -0.07);
    paint.bezierCurveTo(-0.078, -0.158, 0.078, -0.158, 0.06, -0.07);
    paint.bezierCurveTo(0.07, 0.02, 0.092, 0.11, 0.078, 0.23);
    paint.quadraticCurveTo(0.05, 0.19, 0.035, 0.05);
    paint.lineTo(-0.035, 0.05);
    paint.quadraticCurveTo(-0.045, 0.13, -0.068, 0.17);
    paint.quadraticCurveTo(-0.078, 0.06, -0.06, -0.07);
    paint.fill();
  },
  swept(paint) {
    paint.fillStyle = HAIR;
    paint.beginPath();
    paint.ellipse(0, -0.088, 0.056, 0.06, 0, 0, FULL_TURN);
    paint.ellipse(0.034, -0.152, 0.032, 0.029, 0.4, 0, FULL_TURN);
    paint.fill();
  },
  wavy(paint) {
    paint.fillStyle = HAIR;
    paint.beginPath();
    paint.moveTo(-0.058, -0.08);
    paint.bezierCurveTo(-0.076, -0.158, 0.076, -0.158, 0.058, -0.08);
    paint.bezierCurveTo(0.092, -0.03, 0.062, 0.02, 0.092, 0.06);
    paint.bezierCurveTo(0.106, 0.1, 0.07, 0.13, 0.05, 0.115);
    paint.lineTo(-0.05, 0.115);
    paint.bezierCurveTo(-0.07, 0.13, -0.106, 0.1, -0.092, 0.06);
    paint.bezierCurveTo(-0.062, 0.02, -0.092, -0.03, -0.058, -0.08);
    paint.fill();
  },
};

const HAIR_IN_FRONT: Record<Outfit["hair"], (paint: Paint, posture: Posture) => void> = {
  straight(paint, { light }) {
    paint.fillStyle = HAIR;
    paint.beginPath();
    paint.moveTo(-0.05, -0.055);
    paint.bezierCurveTo(-0.064, -0.156, 0.064, -0.156, 0.052, -0.05);
    paint.bezierCurveTo(0.046, -0.09, 0.022, -0.116, -0.014, -0.118);
    paint.bezierCurveTo(-0.034, -0.108, -0.046, -0.088, -0.05, -0.055);
    paint.fill();
    drawHairShine(paint, light, -0.13, 0.034);
  },
  swept(paint, { flower, light }) {
    paint.fillStyle = HAIR;
    paint.beginPath();
    paint.moveTo(-0.05, -0.066);
    paint.bezierCurveTo(-0.062, -0.156, 0.062, -0.156, 0.05, -0.066);
    paint.bezierCurveTo(0.044, -0.104, 0.01, -0.106, -0.02, -0.122);
    paint.bezierCurveTo(-0.036, -0.11, -0.046, -0.09, -0.05, -0.066);
    paint.fill();
    drawHairShine(paint, light, -0.132, 0.034);
    drawBlossom(paint, 0.046, -0.128, 0.014, flower);
    drawEarrings(paint);
  },
  wavy(paint, { light }) {
    paint.fillStyle = HAIR;
    paint.beginPath();
    paint.moveTo(-0.058, -0.034);
    paint.bezierCurveTo(-0.074, -0.158, 0.072, -0.162, 0.058, -0.034);
    paint.bezierCurveTo(0.052, -0.084, 0.034, -0.112, 0.014, -0.122);
    paint.bezierCurveTo(-0.01, -0.106, -0.044, -0.098, -0.058, -0.034);
    paint.fill();
    drawHairShine(paint, light, -0.132, 0.036);
  },
};

function drawEarrings(paint: Paint): void {
  paint.fillStyle = "#fff4d6";
  for (const side of [-1, 1]) {
    paint.beginPath();
    paint.ellipse(side * 0.049, -0.038, 0.0045, 0.011, 0, 0, FULL_TURN);
    paint.fill();
  }
}

function drawTrousers(paint: Paint, { step }: Posture, { bright, shadow }: Cloth, hem: number): void {
  paint.fillStyle = css(mix(shadow, bright, 0.42), 1);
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
  // The panel at the back.
  paint.fillStyle = css(shadow, 1);
  paint.beginPath();
  paint.moveTo(-0.076, -0.54);
  paint.bezierCurveTo(-0.12, -0.34, -0.16 + hem, -0.18, -0.15 + hem * 1.5, -0.05);
  paint.lineTo(0.13 + hem, -0.05);
  paint.bezierCurveTo(0.12, -0.2, 0.1, -0.36, 0.076, -0.54);
  paint.closePath();
  paint.fill();
}

function drawAoDai(paint: Paint, posture: Posture, cloth: Cloth, hem: number): void {
  const { bright, shadow } = cloth;
  paint.fillStyle = drape(paint, cloth);
  paint.beginPath();
  paint.moveTo(-0.027, -0.845);
  paint.bezierCurveTo(-0.045, -0.81, -0.09, -0.805, -0.1, -0.775);
  paint.bezierCurveTo(-0.092, -0.7, -0.06, -0.66, -0.054, -0.6);
  paint.bezierCurveTo(-0.06, -0.55, -0.082, -0.52, -0.082, -0.48);
  paint.bezierCurveTo(-0.09, -0.3, -0.095 + hem, -0.16, -0.1 + hem * 1.3, -0.035);
  paint.quadraticCurveTo(hem, -0.015, 0.085 + hem * 1.3, -0.04);
  paint.bezierCurveTo(0.09 + hem, -0.18, 0.086, -0.32, 0.082, -0.48);
  paint.bezierCurveTo(0.082, -0.52, 0.06, -0.55, 0.054, -0.6);
  paint.bezierCurveTo(0.06, -0.66, 0.092, -0.7, 0.1, -0.775);
  paint.bezierCurveTo(0.09, -0.805, 0.045, -0.81, 0.027, -0.845);
  paint.closePath();
  paint.fill();
  paint.strokeStyle = css(shadow, 0.5);
  paint.lineWidth = 0.005;
  paint.beginPath();
  paint.moveTo(0.02, -0.56);
  paint.bezierCurveTo(0.035, -0.38, 0.03 + hem, -0.2, 0.035 + hem, -0.05);
  paint.moveTo(-0.03, -0.5);
  paint.bezierCurveTo(-0.03, -0.34, -0.045 + hem, -0.2, -0.05 + hem, -0.05);
  paint.moveTo(0.004, -0.832);
  paint.bezierCurveTo(0.04, -0.8, 0.062, -0.77, 0.078, -0.7);
  paint.stroke();
  // The stand-up collar.
  paint.fillStyle = css(mix(bright, WHITE, 0.12), 1);
  paint.beginPath();
  paint.roundRect(-0.027, -0.856, 0.054, 0.024, 0.008);
  paint.fill();
  paint.strokeStyle = css(posture.flower, 0.45);
  paint.lineWidth = 0.004;
  paint.beginPath();
  paint.moveTo(-0.068 + hem, -0.1);
  paint.bezierCurveTo(-0.02 + hem, -0.16, -0.06 + hem * 0.7, -0.24, -0.032 + hem * 0.5, -0.33);
  paint.stroke();
  for (const [x, y, size] of EMBROIDERY) drawBlossom(paint, x + hem * 0.7, y, size, posture.flower);
}

/** The back of the skirt lies on the floor. */
function drawTrain(paint: Paint, _: Posture, { middle, shadow }: Cloth, hem: number): void {
  paint.fillStyle = css(mix(shadow, middle, 0.35), 1);
  paint.beginPath();
  paint.moveTo(-0.05, -0.34);
  paint.bezierCurveTo(-0.1, -0.16, -0.2 + hem, -0.06, -0.23 + hem * 1.4, -0.002);
  paint.quadraticCurveTo(0, 0.014, 0.2 + hem * 1.4, -0.002);
  paint.bezierCurveTo(0.16 + hem, -0.06, 0.1, -0.16, 0.05, -0.34);
  paint.closePath();
  paint.fill();
}

function drawGown(paint: Paint, posture: Posture, cloth: Cloth, hem: number): void {
  const { bright, shadow } = cloth;
  // Bare shoulders.
  paint.fillStyle = skinTone(paint, posture, 0.1);
  paint.beginPath();
  paint.moveTo(-0.022, -0.845);
  paint.bezierCurveTo(-0.04, -0.812, -0.088, -0.812, -0.1, -0.778);
  paint.lineTo(-0.078, -0.7);
  paint.lineTo(0.078, -0.7);
  paint.lineTo(0.1, -0.778);
  paint.bezierCurveTo(0.088, -0.812, 0.04, -0.812, 0.022, -0.845);
  paint.closePath();
  paint.fill();
  paint.strokeStyle = css(posture.skinShade, 0.45);
  paint.lineWidth = 0.003;
  paint.beginPath();
  paint.moveTo(-0.05, -0.795);
  paint.quadraticCurveTo(-0.02, -0.788, -0.008, -0.795);
  paint.moveTo(0.05, -0.795);
  paint.quadraticCurveTo(0.02, -0.788, 0.008, -0.795);
  paint.stroke();

  // A fitted dress that opens below the knee.
  paint.fillStyle = drape(paint, cloth);
  paint.beginPath();
  paint.moveTo(-0.079, -0.745);
  paint.quadraticCurveTo(-0.04, -0.772, 0, -0.735);
  paint.quadraticCurveTo(0.04, -0.772, 0.079, -0.745);
  paint.bezierCurveTo(0.08, -0.69, 0.056, -0.66, 0.052, -0.6);
  paint.bezierCurveTo(0.056, -0.55, 0.086, -0.51, 0.085, -0.45);
  paint.bezierCurveTo(0.084, -0.34, 0.06 + hem * 0.4, -0.27, 0.066 + hem * 0.7, -0.21);
  paint.bezierCurveTo(0.08 + hem, -0.12, 0.12 + hem, -0.05, 0.15 + hem * 1.3, -0.006);
  paint.quadraticCurveTo(hem, 0.012, -0.15 + hem * 1.3, -0.006);
  paint.bezierCurveTo(-0.12 + hem, -0.05, -0.08 + hem, -0.12, -0.066 + hem * 0.7, -0.21);
  paint.bezierCurveTo(-0.06 + hem * 0.4, -0.27, -0.084, -0.34, -0.085, -0.45);
  paint.bezierCurveTo(-0.086, -0.51, -0.056, -0.55, -0.052, -0.6);
  paint.bezierCurveTo(-0.056, -0.66, -0.08, -0.69, -0.079, -0.745);
  paint.closePath();
  paint.fill();
  paint.strokeStyle = css(shadow, 0.5);
  paint.lineWidth = 0.005;
  paint.beginPath();
  for (const fold of [-0.09, -0.045, 0.005, 0.055, 0.1]) {
    paint.moveTo(fold * 0.35 + hem * 0.5, -0.25);
    paint.quadraticCurveTo(fold * 0.6 + hem, -0.1, fold + hem * 1.3, -0.01);
  }
  paint.moveTo(-0.05, -0.6);
  paint.quadraticCurveTo(0.01, -0.57, 0.052, -0.6);
  paint.stroke();
  // Sequins, thicker at the waist and thinner towards the floor.
  paint.fillStyle = css(mix(bright, WHITE, 0.65), 0.85);
  paint.beginPath();
  for (let sequin = 0; sequin < SEQUINS; sequin += 1) {
    const down = (sequin / SEQUINS) ** 1.4;
    const x = Math.sin(sequin * GOLDEN_ANGLE) * (0.05 + (down > 0.7 ? (down - 0.7) * 0.2 : 0)) + hem * down;
    const y = -0.73 + down * 0.69;
    const size = 0.0022 + (sequin % 3) * 0.0008;
    paint.moveTo(x + size, y);
    paint.arc(x, y, size, 0, FULL_TURN);
  }
  paint.fill();
  drawNecklace(paint);
}

function drawNecklace(paint: Paint): void {
  paint.fillStyle = "#fff1cf";
  paint.beginPath();
  for (let stone = -3; stone <= 3; stone += 1) {
    const [x, y] = [stone * 0.0095, -0.795 - (stone / 3) ** 2 * 0.018];
    paint.moveTo(x + 0.0034, y);
    paint.arc(x, y, 0.0034, 0, FULL_TURN);
  }
  paint.fill();
}

function drawSandals(paint: Paint, posture: Posture): void {
  const { step } = posture;
  for (const side of [-1, 1]) {
    const foot = side * 0.032 - step * side * 0.022;
    paint.strokeStyle = css(mix(posture.skin, posture.skinShade, side > 0 ? 0.35 : 0.1), 1);
    paint.lineWidth = 0.03;
    paint.lineCap = "round";
    paint.beginPath();
    paint.moveTo(side * 0.032, -0.26);
    paint.lineTo(foot, -0.02);
    paint.stroke();
    paint.fillStyle = "#7a4a34";
    paint.beginPath();
    paint.ellipse(foot + side * 0.008, -0.007, 0.027, 0.0095, 0, 0, FULL_TURN);
    paint.fill();
  }
}

/** A loose blouse tucked into a wide skirt that ends above the ankles. */
function drawBlouse(paint: Paint, posture: Posture, cloth: Cloth, hem: number): void {
  const { flower, light, skinShade } = posture;
  const skirt = skirtCloth(flower, light);
  paint.fillStyle = drape(paint, skirt);
  paint.beginPath();
  paint.moveTo(-0.055, -0.59);
  paint.bezierCurveTo(-0.1, -0.46, -0.13 + hem, -0.28, -0.155 + hem * 1.4, -0.12);
  paint.quadraticCurveTo(-0.08 + hem, -0.085, hem, -0.105);
  paint.quadraticCurveTo(0.08 + hem, -0.085, 0.15 + hem * 1.4, -0.12);
  paint.bezierCurveTo(0.125 + hem, -0.28, 0.1, -0.46, 0.055, -0.59);
  paint.closePath();
  paint.fill();
  paint.strokeStyle = css(skirt.shadow, 0.55);
  paint.lineWidth = 0.005;
  paint.beginPath();
  for (const fold of [-0.1, -0.05, 0.005, 0.055, 0.1]) {
    paint.moveTo(fold * 0.42, -0.56);
    paint.quadraticCurveTo(fold * 0.8 + hem * 0.6, -0.32, fold + hem * 1.3, -0.12);
  }
  paint.stroke();

  paint.fillStyle = drape(paint, cloth);
  paint.beginPath();
  paint.moveTo(-0.034, -0.83);
  paint.bezierCurveTo(-0.06, -0.812, -0.096, -0.808, -0.107, -0.772);
  paint.bezierCurveTo(-0.1, -0.7, -0.082, -0.65, -0.064, -0.585);
  paint.quadraticCurveTo(0, -0.568, 0.064, -0.585);
  paint.bezierCurveTo(0.082, -0.65, 0.1, -0.7, 0.107, -0.772);
  paint.bezierCurveTo(0.096, -0.808, 0.06, -0.812, 0.034, -0.83);
  paint.lineTo(0, -0.752);
  paint.closePath();
  paint.fill();
  paint.fillStyle = css(mix(posture.skin, skinShade, 0.2), 1);
  paint.beginPath();
  paint.moveTo(-0.027, -0.838);
  paint.lineTo(0.027, -0.838);
  paint.lineTo(0, -0.758);
  paint.closePath();
  paint.fill();
  paint.strokeStyle = css(cloth.shadow, 0.5);
  paint.lineWidth = 0.004;
  paint.beginPath();
  paint.moveTo(0, -0.752);
  paint.lineTo(0.002, -0.58);
  paint.moveTo(-0.055, -0.7);
  paint.quadraticCurveTo(-0.045, -0.64, -0.03, -0.585);
  paint.moveTo(0.055, -0.7);
  paint.quadraticCurveTo(0.045, -0.64, 0.03, -0.585);
  paint.stroke();
  paint.fillStyle = "#8a5a3c";
  paint.fillRect(-0.058, -0.596, 0.116, 0.017);
}

/** The skirt takes a deeper shade of the flower of the evening. */
function skirtCloth(flower: Color, light: Color): Cloth {
  const color = mix(flower, [96, 62, 70], 0.4);
  return { bright: mix(color, light, 0.1), middle: mix(color, [60, 36, 46], 0.35), shadow: mix(color, [36, 20, 30], 0.72) };
}

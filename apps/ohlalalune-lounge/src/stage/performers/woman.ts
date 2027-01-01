import type { Paint } from "@/stage/drawing/brush";
import { type Color, css, mix, WHITE } from "@/stage/drawing/color";
import { FULL_TURN } from "@/stage/drawing/numbers";

import type { Costume, Cut } from "./costumes";
import { drawFace, drawNeck, type Look } from "./face";
import { fold, inside, soft } from "./modelling";
import {
  type Arms,
  type Cloth,
  drape,
  drawArms,
  drawBlossom,
  atHead,
  hipsOf,
  modelBody,
  NECK_TILT,
  type Posture,
  skinTone,
  underLight,
} from "./singerParts";
import { drawHeaddress, type WomanHair } from "./womanHair";

const EMBROIDERY = [
  [-0.045, -0.2, 0.014],
  [-0.02, -0.25, 0.012],
  [-0.052, -0.29, 0.01],
  [-0.02, -0.15, 0.013],
  [0.045, -0.72, 0.012],
  [0.06, -0.69, 0.009],
] as const;
/** How far a hem swings with the sway. Further than this, it would leave the legs behind. */
const HEM_SWAY = 1.05;
const SHOE = "#2a1a20";
const SEQUINS = 46;
const GOLDEN_ANGLE = 2.4;

interface Outfit {
  /** What is seen behind the hair, such as a train. */
  drawBehind(paint: Paint, posture: Posture, cloth: Cloth, hem: number): void;
  drawFront(paint: Paint, posture: Posture, cloth: Cloth, hem: number): void;
  arms: Arms;
}

const AO_DAI: Outfit = {
  drawBehind: drawTrousers,
  drawFront: drawAoDai,
  arms: { shoulder: 0.08, width: 0.04, sleeve: 1 },
};
const CASUAL: Outfit = {
  drawBehind: drawSandals,
  drawFront: drawBlouse,
  arms: { shoulder: 0.084, width: 0.048, sleeve: 0.42 },
};
const SILK: Outfit = {
  drawBehind: drawSandals,
  drawFront: drawSlipDress,
  arms: { shoulder: 0.08, width: 0.04, sleeve: 0 },
};
const STREET: Outfit = {
  drawBehind: drawJeans,
  drawFront: drawBikerJacket,
  arms: { shoulder: 0.09, width: 0.05, sleeve: 0.96 },
};
const FORMAL = {
  gown: { drawBehind: drawTrain, drawFront: drawGown, arms: { shoulder: 0.082, width: 0.04, sleeve: 0 } },
  trouser_suit: { drawBehind: drawWideTrousers, drawFront: drawBlazer, arms: { shoulder: 0.09, width: 0.046, sleeve: 0.94 } },
} satisfies Record<string, Outfit>;

/** What one woman of the house wears of every cut, and what tells her from the others. */
export interface WomanStyle {
  face: Look;
  hair: Record<Cut, WomanHair>;
  formal: keyof typeof FORMAL;
}

function outfitOf(cut: Cut, { formal }: WomanStyle): Outfit {
  const outfits: Record<Cut, Outfit> = { ao_dai: AO_DAI, formal: FORMAL[formal], casual: CASUAL, silk: SILK, street: STREET };
  return outfits[cut];
}

export function drawWoman(paint: Paint, posture: Posture, costume: Costume, style: WomanStyle): void {
  const { headTilt, step, sway } = posture;
  const hips = hipsOf(posture);
  const cloth = underLight(costume, posture.light);
  const { arms, drawBehind, drawFront } = outfitOf(costume.cut, style);
  const hair = style.hair[costume.cut];
  const hem = sway * HEM_SWAY + step * 0.012;
  drawBehind(paint, posture, cloth, hem);
  paint.save();
  paint.translate(hips, 0);
  atHead(paint, headTilt, () => {
    if (costume.headdress) drawHeaddress(paint, underLight(costume.headdress, posture.light));
    hair.drawBehind(paint, posture);
  });
  atHead(paint, headTilt * NECK_TILT, () => drawNeck(paint, posture, style.face));
  drawFront(paint, posture, cloth, hem);
  atHead(paint, headTilt, () => {
    drawFace(paint, posture, style.face);
    hair.drawInFront(paint, posture);
  });
  drawArms(paint, posture, cloth, arms);
  atHead(paint, headTilt, () => hair.drawOverShoulder?.(paint, posture));
  paint.restore();
}

/** Silk trousers that fall over the shoes, and the panel at the back. */
function drawTrousers(paint: Paint, posture: Posture, { bright, shadow }: Cloth, hem: number): void {
  const { step } = posture;
  const hips = hipsOf(posture);
  const silk = mix(shadow, bright, 0.62);
  for (const side of [-1, 1]) {
    const foot = side * 0.058 - step * side * 0.024 + hem * 0.25;
    paint.fillStyle = SHOE;
    paint.beginPath();
    paint.ellipse(foot + side * 0.012, -0.005, 0.03, 0.01, 0, 0, FULL_TURN);
    paint.fill();
    paint.fillStyle = css(silk, 1);
    paint.beginPath();
    paint.moveTo(hips, -0.56);
    paint.lineTo(hips + side * 0.05, -0.56);
    paint.bezierCurveTo(hips + side * 0.09, -0.42, foot + side * 0.044, -0.18, foot + side * 0.048, -0.006);
    paint.quadraticCurveTo(foot, 0.002, foot - side * 0.046, -0.006);
    paint.bezierCurveTo(foot - side * 0.036, -0.18, hips * 0.7 + side * 0.004, -0.3, hips - side * 0.004, -0.42);
    paint.closePath();
    paint.fill();
    inside(paint, () => {
      soft(paint, foot + 0.05, -0.16, 0.034, 0.26, shadow, 0.8);
      soft(paint, foot - 0.05, -0.16, 0.02, 0.26, shadow, 0.5);
      fold(paint, shadow, 0.004, 0.6, () => {
        paint.moveTo(foot - side * 0.008, -0.2);
        paint.quadraticCurveTo(foot + side * 0.01, -0.1, foot + side * 0.002, -0.008);
      });
    });
  }
  // The panel at the back.
  paint.fillStyle = css(shadow, 1);
  paint.beginPath();
  paint.moveTo(hips - 0.05, -0.56);
  paint.bezierCurveTo(hips - 0.12, -0.4, -0.122 + hem, -0.18, -0.126 + hem * 1.5, -0.05);
  paint.lineTo(0.118 + hem * 1.5, -0.05);
  paint.bezierCurveTo(0.112 + hem, -0.2, hips + 0.1, -0.4, hips + 0.05, -0.56);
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
  modelBody(paint, cloth, { half: 0.085, top: -0.8, waist: -0.6, bottom: -0.04 });
  fold(paint, shadow, 0.0045, 0.85, () => {
    paint.moveTo(0.02, -0.56);
    paint.bezierCurveTo(0.035, -0.38, 0.03 + hem, -0.2, 0.035 + hem, -0.05);
    paint.moveTo(-0.03, -0.5);
    paint.bezierCurveTo(-0.03, -0.34, -0.045 + hem, -0.2, -0.05 + hem, -0.05);
    paint.moveTo(0.004, -0.832);
    paint.bezierCurveTo(0.04, -0.8, 0.062, -0.77, 0.078, -0.7);
  });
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
function drawTrain(paint: Paint, posture: Posture, { middle, shadow }: Cloth, hem: number): void {
  const hips = hipsOf(posture);
  paint.fillStyle = css(mix(shadow, middle, 0.35), 1);
  paint.beginPath();
  paint.moveTo(hips - 0.05, -0.36);
  paint.bezierCurveTo(hips - 0.1, -0.16, -0.2 + hem, -0.06, -0.23 + hem * 1.4, -0.002);
  paint.quadraticCurveTo(0, 0.014, 0.2 + hem * 1.4, -0.002);
  paint.bezierCurveTo(0.16 + hem, -0.06, hips + 0.1, -0.16, hips + 0.05, -0.36);
  paint.closePath();
  paint.fill();
}

function drawBareShoulders(paint: Paint, posture: Posture): void {
  paint.fillStyle = skinTone(paint, posture, 0.1);
  paint.beginPath();
  paint.moveTo(-0.022, -0.845);
  paint.bezierCurveTo(-0.04, -0.812, -0.088, -0.812, -0.1, -0.778);
  paint.lineTo(-0.07, -0.71);
  paint.lineTo(0.07, -0.71);
  paint.lineTo(0.1, -0.778);
  paint.bezierCurveTo(0.088, -0.812, 0.044, -0.812, 0.026, -0.838);
  paint.quadraticCurveTo(0, -0.805, -0.026, -0.838);
  paint.closePath();
  paint.fill();
  fold(paint, posture.skinShade, 0.003, 0.8, () => {
    paint.moveTo(-0.05, -0.795);
    paint.quadraticCurveTo(-0.02, -0.788, -0.008, -0.795);
    paint.moveTo(0.05, -0.795);
    paint.quadraticCurveTo(0.02, -0.788, 0.008, -0.795);
  });
}

function drawGown(paint: Paint, posture: Posture, cloth: Cloth, hem: number): void {
  const { bright, shadow } = cloth;
  drawBareShoulders(paint, posture);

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
  modelBody(paint, cloth, { half: 0.08, top: -0.75, waist: -0.6, bottom: -0.1 });
  fold(paint, shadow, 0.0045, 0.85, () => {
    for (const fold of [-0.09, -0.045, 0.005, 0.055, 0.1]) {
      paint.moveTo(fold * 0.35 + hem * 0.5, -0.25);
      paint.quadraticCurveTo(fold * 0.6 + hem, -0.1, fold + hem * 1.3, -0.01);
    }
    paint.moveTo(-0.05, -0.6);
    paint.quadraticCurveTo(0.01, -0.57, 0.052, -0.6);
  });
  // Velvet shines by itself.
  if (!cloth.fabric) drawSequins(paint, bright, hem);
  drawNecklace(paint);
}

/** Thicker at the waist, and thinner towards the floor. */
function drawSequins(paint: Paint, bright: Color, hem: number): void {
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
}

/** Wide legs that fall straight from the waist. */
function drawWideTrousers(paint: Paint, posture: Posture, cloth: Cloth, hem: number): void {
  drawTrouserLegs(paint, posture, cloth, hem, 0.05);
}

const JEANS: Cloth = { bright: [92, 112, 152], middle: [54, 68, 104], shadow: [22, 26, 48] };
const BOOT = "#2c1c1c";

/** Close to the leg, over a pair of boots. */
function drawJeans(paint: Paint, posture: Posture, _: Cloth, hem: number): void {
  for (const side of [-1, 1]) {
    const foot = side * 0.06 - posture.step * side * 0.026 + hem * 0.2;
    paint.fillStyle = BOOT;
    paint.beginPath();
    paint.roundRect(foot - 0.026, -0.075, 0.052, 0.07, 0.01);
    paint.ellipse(foot + side * 0.01, -0.009, 0.034, 0.0125, 0, 0, FULL_TURN);
    paint.fill();
  }
  paint.save();
  paint.translate(0, -0.05);
  drawTrouserLegs(paint, posture, underLight(JEANS, posture.light), hem * 0.5, 0.029);
  paint.restore();
}

/** `half` is half of the width at the foot. */
function drawTrouserLegs(paint: Paint, posture: Posture, cloth: Cloth, hem: number, half: number): void {
  const { step } = posture;
  const hips = hipsOf(posture);
  paint.fillStyle = drape(paint, { bright: mix(cloth.bright, cloth.middle, 0.55), middle: cloth.middle, shadow: cloth.shadow });
  for (const side of [-1, 1]) {
    const foot = side * 0.06 - step * side * 0.026 + hem * 0.4;
    paint.beginPath();
    paint.moveTo(hips, -0.54);
    paint.lineTo(hips + side * 0.06, -0.54);
    paint.bezierCurveTo(hips + side * 0.1, -0.4, foot + side * half, -0.16, foot + side * (half + 0.002), -0.004);
    paint.lineTo(foot - side * half, -0.004);
    paint.bezierCurveTo(foot - side * half * 0.8, -0.2, hips * 0.7 + side * 0.004, -0.34, hips - side * 0.006, -0.46);
    paint.closePath();
    paint.fill();
    inside(paint, () => {
      soft(paint, side * 0.056 + 0.05, -0.2, 0.034, 0.3, cloth.shadow, 0.95);
      soft(paint, side * 0.056 - 0.05, -0.2, 0.02, 0.3, cloth.shadow, 0.7);
      soft(paint, 0, -0.44, 0.1, 0.08, cloth.shadow, 0.9);
      fold(paint, cloth.shadow, 0.004, 0.7, () => {
        paint.moveTo(side * 0.05, -0.42);
        paint.quadraticCurveTo(side * 0.062, -0.2, foot, -0.01);
      });
    });
  }
}

/** One button at the waist, and bare skin above it. */
function drawBlazer(paint: Paint, posture: Posture, cloth: Cloth): void {
  paint.fillStyle = skinTone(paint, posture, 0.08);
  paint.beginPath();
  paint.moveTo(-0.026, -0.845);
  paint.quadraticCurveTo(0, -0.815, 0.026, -0.845);
  paint.lineTo(0.05, -0.76);
  paint.lineTo(0, -0.63);
  paint.lineTo(-0.05, -0.76);
  paint.closePath();
  paint.fill();
  for (const side of [-1, 1]) {
    paint.fillStyle = drape(paint, cloth);
    paint.beginPath();
    paint.moveTo(side * 0.028, -0.84);
    paint.bezierCurveTo(side * 0.05, -0.816, side * 0.1, -0.812, side * 0.112, -0.775);
    paint.bezierCurveTo(side * 0.104, -0.7, side * 0.07, -0.66, side * 0.062, -0.6);
    paint.bezierCurveTo(side * 0.066, -0.54, side * 0.096, -0.5, side * 0.1, -0.42);
    paint.quadraticCurveTo(side * 0.05, -0.402, -side * 0.004, -0.424);
    paint.lineTo(-side * 0.004, -0.612);
    paint.quadraticCurveTo(side * 0.036, -0.72, side * 0.028, -0.84);
    paint.fill();
    modelBody(paint, cloth, { half: 0.095, top: -0.8, waist: -0.6, bottom: -0.42 });
    // Lapels.
    paint.fillStyle = css(mix(cloth.shadow, cloth.middle, 0.35), 1);
    paint.beginPath();
    paint.moveTo(side * 0.028, -0.842);
    paint.lineTo(side * 0.066, -0.768);
    paint.lineTo(side * 0.05, -0.748);
    paint.lineTo(side * 0.06, -0.73);
    paint.lineTo(0, -0.606);
    paint.quadraticCurveTo(side * 0.038, -0.72, side * 0.028, -0.842);
    paint.fill();
  }
  paint.fillStyle = css(mix(cloth.bright, WHITE, 0.4), 1);
  paint.beginPath();
  paint.arc(0.004, -0.594, 0.006, 0, FULL_TURN);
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
  modelBody(paint, skirt, { half: 0.13, top: -0.56, waist: -0.5, bottom: -0.12 });
  fold(paint, skirt.shadow, 0.006, 0.95, () => {
    for (const fold of [-0.1, -0.05, 0.005, 0.055, 0.1]) {
      paint.moveTo(fold * 0.42, -0.56);
      paint.quadraticCurveTo(fold * 0.8 + hem * 0.6, -0.32, fold + hem * 1.3, -0.12);
    }
  });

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
  modelBody(paint, cloth, { half: 0.088, top: -0.8, waist: -0.6, bottom: -0.58 });
  paint.fillStyle = css(mix(posture.skin, skinShade, 0.2), 1);
  paint.beginPath();
  paint.moveTo(-0.034, -0.832);
  paint.quadraticCurveTo(0, -0.808, 0.034, -0.832);
  paint.lineTo(0, -0.75);
  paint.closePath();
  paint.fill();
  fold(paint, cloth.shadow, 0.004, 0.85, () => {
    paint.moveTo(0, -0.752);
    paint.lineTo(0.002, -0.58);
    paint.moveTo(-0.055, -0.7);
    paint.quadraticCurveTo(-0.045, -0.64, -0.03, -0.585);
    paint.moveTo(0.055, -0.7);
    paint.quadraticCurveTo(0.045, -0.64, 0.03, -0.585);
  });
  paint.fillStyle = "#8a5a3c";
  paint.fillRect(-0.058, -0.596, 0.116, 0.017);
}

/** The skirt takes a deeper shade of the flower of the evening. */
function skirtCloth(flower: Color, light: Color): Cloth {
  const color = mix(flower, [96, 62, 70], 0.4);
  return { bright: mix(color, light, 0.1), middle: mix(color, [60, 36, 46], 0.35), shadow: mix(color, [36, 20, 30], 0.72) };
}

/** Silk cut on the bias: two thin straps, soft folds at the neck, and open at one side. */
function drawSlipDress(paint: Paint, posture: Posture, cloth: Cloth, hem: number): void {
  const { shadow } = cloth;
  drawBareShoulders(paint, posture);
  paint.strokeStyle = css(cloth.bright, 1);
  paint.lineWidth = 0.005;
  paint.beginPath();
  for (const side of [-1, 1]) {
    paint.moveTo(side * 0.056, -0.808);
    paint.quadraticCurveTo(side * 0.066, -0.775, side * 0.064, -0.735);
  }
  paint.stroke();
  paint.fillStyle = drape(paint, cloth);
  paint.beginPath();
  paint.moveTo(-0.079, -0.735);
  paint.quadraticCurveTo(-0.064, -0.75, -0.056, -0.742);
  paint.quadraticCurveTo(-0.01, -0.7, 0.056, -0.742);
  paint.quadraticCurveTo(0.064, -0.75, 0.079, -0.735);
  paint.bezierCurveTo(0.08, -0.68, 0.06, -0.65, 0.057, -0.6);
  paint.bezierCurveTo(0.06, -0.55, 0.086, -0.51, 0.085, -0.45);
  paint.bezierCurveTo(0.088, -0.34, 0.088 + hem, -0.2, 0.094 + hem * 1.3, -0.085);
  paint.lineTo(0.06 + hem * 1.3, -0.078);
  paint.quadraticCurveTo(0.052 + hem * 0.8, -0.18, 0.034, -0.285);
  paint.quadraticCurveTo(0.022 + hem * 0.8, -0.18, 0.008 + hem * 1.3, -0.072);
  paint.quadraticCurveTo(-0.05 + hem, -0.066, -0.094 + hem * 1.3, -0.085);
  paint.bezierCurveTo(-0.088 + hem, -0.2, -0.088, -0.34, -0.085, -0.45);
  paint.bezierCurveTo(-0.086, -0.51, -0.06, -0.55, -0.057, -0.6);
  paint.bezierCurveTo(-0.06, -0.65, -0.08, -0.68, -0.079, -0.735);
  paint.closePath();
  paint.fill();
  modelBody(paint, cloth, { half: 0.08, top: -0.74, waist: -0.6, bottom: -0.08 });
  fold(paint, shadow, 0.004, 0.75, () => {
    for (const drop of [0.016, 0.034]) {
      paint.moveTo(-0.058 + drop * 0.3, -0.735 + drop * 0.5);
      paint.quadraticCurveTo(-0.006, -0.69 + drop, 0.058 - drop * 0.3, -0.735 + drop * 0.5);
    }
    paint.moveTo(-0.05, -0.56);
    paint.bezierCurveTo(0, -0.46, 0.02, -0.38, 0.034, -0.285);
    paint.moveTo(-0.04, -0.4);
    paint.quadraticCurveTo(-0.05 + hem * 0.6, -0.24, -0.045 + hem, -0.08);
  });
  drawNecklace(paint);
}

const TEE: Cloth = { bright: [246, 240, 234], middle: [206, 194, 192], shadow: [126, 108, 114] };
const ZIP = "#d9d2cf";

/** A short leather jacket, open over a white tee. */
function drawBikerJacket(paint: Paint, posture: Posture, cloth: Cloth): void {
  const tee = underLight(TEE, posture.light);
  paint.fillStyle = skinTone(paint, posture, 0.06);
  paint.beginPath();
  paint.moveTo(-0.026, -0.845);
  paint.quadraticCurveTo(0, -0.79, 0.026, -0.845);
  paint.lineTo(0.05, -0.775);
  paint.lineTo(-0.05, -0.775);
  paint.closePath();
  paint.fill();
  paint.fillStyle = drape(paint, tee);
  paint.beginPath();
  paint.moveTo(-0.05, -0.812);
  paint.quadraticCurveTo(0, -0.762, 0.05, -0.812);
  paint.bezierCurveTo(0.07, -0.7, 0.056, -0.64, 0.062, -0.545);
  paint.quadraticCurveTo(0, -0.53, -0.062, -0.545);
  paint.bezierCurveTo(-0.056, -0.64, -0.07, -0.7, -0.05, -0.812);
  paint.fill();
  modelBody(paint, tee, { half: 0.07, top: -0.8, waist: -0.62, bottom: -0.54 });
  for (const side of [-1, 1]) {
    paint.fillStyle = drape(paint, cloth);
    paint.beginPath();
    paint.moveTo(side * 0.032, -0.842);
    paint.bezierCurveTo(side * 0.052, -0.816, side * 0.1, -0.814, side * 0.114, -0.775);
    paint.bezierCurveTo(side * 0.108, -0.7, side * 0.082, -0.66, side * 0.08, -0.565);
    paint.quadraticCurveTo(side * 0.056, -0.552, side * 0.034, -0.56);
    paint.bezierCurveTo(side * 0.044, -0.66, side * 0.03, -0.74, side * 0.032, -0.842);
    paint.fill();
    modelBody(paint, cloth, { half: 0.1, top: -0.81, waist: -0.64, bottom: -0.56 });
    paint.strokeStyle = ZIP;
    paint.lineWidth = 0.0028;
    paint.beginPath();
    paint.moveTo(side * 0.039, -0.72);
    paint.quadraticCurveTo(side * 0.042, -0.64, side * 0.035, -0.562);
    paint.stroke();
    // A wide collar that is never closed.
    paint.fillStyle = css(mix(cloth.middle, cloth.bright, side < 0 ? 0.55 : 0.2), 1);
    paint.beginPath();
    paint.moveTo(side * 0.028, -0.85);
    paint.lineTo(side * 0.078, -0.79);
    paint.lineTo(side * 0.062, -0.772);
    paint.lineTo(side * 0.066, -0.752);
    paint.lineTo(side * 0.038, -0.7);
    paint.quadraticCurveTo(side * 0.044, -0.78, side * 0.028, -0.85);
    paint.fill();
    paint.strokeStyle = css(cloth.shadow, 0.8);
    paint.lineWidth = 0.0016;
    paint.stroke();
  }
}

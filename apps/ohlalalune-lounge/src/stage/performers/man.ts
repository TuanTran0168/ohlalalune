import type { Paint } from "@/stage/drawing/brush";
import { type Color, css, mix, WHITE } from "@/stage/drawing/color";
import { FULL_TURN } from "@/stage/drawing/numbers";

import type { Costume, Cut } from "./costumes";
import { drawFace, drawNeck, type Look } from "./face";
import type { DrawManHair } from "./manHair";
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
  underLight,
} from "./singerParts";

const SHIRT: Color = [244, 238, 230];
const BOW_TIE = "#1d1418";
const SHOE = "#160e12";
const HIP = -0.46;
const WAIST = -0.56;

const BELT = "#6b4028";
const BUCKLE = "#e3c07a";
const ZIP = "#d9d2cf";
const KNIT: Color = [34, 28, 38];
const NIGHT: Color = [10, 5, 12];
const DENIM: Color = [66, 82, 118];

/** What one man of the house wears of every cut, and what tells him from the others. */
export interface ManStyle {
  face: Look;
  hair: Record<Cut, DrawManHair>;
  neckwear: "bow_tie" | "open_collar" | "turtleneck";
  casual: "open_shirt" | "jacket";
}

/** A men's ao dai, a suit, or what one wears in a garden. */
export function drawMan(paint: Paint, posture: Posture, costume: Costume, style: ManStyle): void {
  const { headTilt, light } = posture;
  const cloth = underLight(costume, light);
  const { arms, drawBody, trousers } = outfitOf(costume.cut, style);
  drawLegs(paint, posture, trousers(cloth, light));
  paint.save();
  paint.translate(hipsOf(posture), 0);
  atHead(paint, headTilt * NECK_TILT, () => drawNeck(paint, posture, style.face));
  drawBody(paint, posture, cloth);
  atHead(paint, headTilt, () => {
    drawFace(paint, posture, style.face);
    style.hair[costume.cut](paint, posture, cloth);
  });
  drawArms(paint, posture, cloth, arms);
  paint.restore();
}

interface Outfit {
  trousers(cloth: Cloth, light: Color): Color;
  drawBody(paint: Paint, posture: Posture, cloth: Cloth): void;
  arms: Arms;
}

const AO_DAI: Outfit = {
  trousers: ({ shadow }, light) => mix(mix(SHIRT, light, 0.3), shadow, 0.25),
  drawBody: (paint, { step, sway }, cloth) => drawLongTunic(paint, cloth, sway * 0.9 + step * 0.01),
  arms: { shoulder: 0.1, width: 0.05, sleeve: 1 },
};

const suitWith = (neckwear: ManStyle["neckwear"]): Outfit => ({
  trousers: ({ middle, shadow }) => mix(shadow, middle, 0.45),
  drawBody: (paint, posture, cloth) => drawSuit(paint, posture, cloth, neckwear),
  arms: { shoulder: 0.1, width: 0.052, sleeve: 0.95 },
});

const SILK: Outfit = {
  trousers: ({ shadow }) => mix(shadow, NIGHT, 0.55),
  drawBody: (paint, posture, cloth) => drawOpenShirt(paint, posture, cloth, { opensTo: -0.68, hasBelt: false }),
  arms: { shoulder: 0.1, width: 0.054, sleeve: 0.97 },
};
const STREET: Outfit = {
  trousers: (_, light) => mix(KNIT, light, 0.08),
  drawBody: (paint, posture, cloth) => drawJacket(paint, posture, cloth, { tee: SHIRT, hasZip: true }),
  arms: { shoulder: 0.102, width: 0.054, sleeve: 0.96 },
};

const denim: Outfit["trousers"] = (_, light) => mix(DENIM, light, 0.12);
const CASUAL: Record<ManStyle["casual"], Outfit> = {
  open_shirt: {
    trousers: denim,
    drawBody: (paint, posture, cloth) => drawOpenShirt(paint, posture, cloth, { opensTo: -0.735, hasBelt: true }),
    arms: { shoulder: 0.1, width: 0.052, sleeve: 0.42 },
  },
  jacket: {
    trousers: denim,
    drawBody: (paint, posture, cloth) => drawJacket(paint, posture, cloth, { tee: KNIT, hasZip: false }),
    arms: { shoulder: 0.102, width: 0.054, sleeve: 0.96 },
  },
};

function outfitOf(cut: Cut, { casual, neckwear }: ManStyle): Outfit {
  const outfits: Record<Cut, Outfit> = {
    ao_dai: AO_DAI,
    formal: suitWith(neckwear),
    casual: CASUAL[casual],
    silk: SILK,
    street: STREET,
  };
  return outfits[cut];
}

/** The feet stand still, and the legs reach up into whatever is worn above them. */
function drawLegs(paint: Paint, posture: Posture, color: Color): void {
  const { step } = posture;
  const hips = hipsOf(posture);
  const shade = mix(color, NIGHT, 0.62);
  for (const side of [-1, 1]) {
    const foot = side * 0.05 - step * side * 0.028;
    paint.fillStyle = css(color, 1);
    paint.beginPath();
    paint.moveTo(hips, WAIST);
    paint.lineTo(hips + side * 0.06, WAIST);
    paint.quadraticCurveTo(hips + side * 0.08, HIP - 0.04, hips + side * 0.082, HIP);
    paint.bezierCurveTo(hips * 0.7 + side * 0.086, -0.3, foot + side * 0.034, -0.16, foot + side * 0.027, -0.014);
    paint.quadraticCurveTo(foot, -0.006, foot - side * 0.023, -0.014);
    paint.bezierCurveTo(foot - side * 0.024, -0.2, hips * 0.7 + side * 0.008, -0.34, hips - side * 0.004, HIP + 0.02);
    paint.closePath();
    paint.fill();
    inside(paint, () => {
      const middle = hips * 0.6 + side * 0.046;
      soft(paint, middle + 0.04, -0.24, 0.03, 0.26, shade, 0.9);
      soft(paint, middle - 0.042, -0.24, 0.016, 0.26, shade, 0.6);
      soft(paint, middle - 0.012, -0.28, 0.014, 0.2, mix(color, WHITE, 0.3), 0.3);
      soft(paint, hips, HIP + 0.03, 0.11, 0.07, shade, 0.8);
      fold(paint, shade, 0.004, 0.45, () => {
        paint.moveTo(middle - 0.022, -0.225);
        paint.quadraticCurveTo(middle, -0.212, middle + 0.024, -0.226);
        paint.moveTo(foot - 0.024, -0.05);
        paint.quadraticCurveTo(foot, -0.036, foot + 0.026, -0.052);
      });
    });
    drawShoe(paint, foot + side * 0.008, side);
  }
}

/** Polished leather: dark, with the lamps in its toe. */
function drawShoe(paint: Paint, x: number, side: number): void {
  paint.fillStyle = SHOE;
  paint.beginPath();
  paint.moveTo(x - side * 0.028, -0.016);
  paint.bezierCurveTo(x - side * 0.01, -0.03, x + side * 0.018, -0.026, x + side * 0.034, -0.01);
  paint.quadraticCurveTo(x + side * 0.036, 0.001, x + side * 0.026, 0.002);
  paint.lineTo(x - side * 0.028, 0.002);
  paint.closePath();
  paint.fill();
  soft(paint, x + side * 0.014, -0.016, 0.014, 0.005, WHITE, 0.3);
}

/** Broad shoulders and straight sides down to `bottom`. */
function outlineBody(paint: Paint, bottom: number, flare: number, hem: number): void {
  paint.beginPath();
  paint.moveTo(-0.034, -0.838);
  paint.bezierCurveTo(-0.052, -0.812, -0.1, -0.812, -0.122, -0.776);
  paint.bezierCurveTo(-0.118, -0.7, -0.092, -0.65, -0.084, -0.575);
  paint.bezierCurveTo(-0.083, -0.5, -0.09 - flare * 0.5, bottom - 0.08, -0.09 - flare + hem, bottom);
  paint.quadraticCurveTo(hem, bottom + 0.016, 0.09 + flare + hem, bottom);
  paint.bezierCurveTo(0.09 + flare * 0.5, bottom - 0.08, 0.083, -0.5, 0.084, -0.575);
  paint.bezierCurveTo(0.092, -0.65, 0.118, -0.7, 0.122, -0.776);
  paint.bezierCurveTo(0.1, -0.812, 0.052, -0.812, 0.034, -0.838);
  paint.quadraticCurveTo(0, -0.81, -0.034, -0.838);
  paint.closePath();
}

function drawLongTunic(paint: Paint, cloth: Cloth, hem: number): void {
  outlineBody(paint, -0.21, 0.014, hem);
  paint.fillStyle = drape(paint, cloth);
  paint.fill();
  modelBody(paint, cloth, { half: 0.11, top: -0.82, waist: -0.56, bottom: -0.21 });
  // The flap closes along the right side, and both sides are slit from the hip.
  fold(paint, cloth.shadow, 0.0045, 0.9, () => {
    paint.moveTo(0.012, -0.83);
    paint.bezierCurveTo(0.05, -0.79, 0.085, -0.76, 0.094, -0.7);
    paint.moveTo(-0.074, HIP);
    paint.lineTo(-0.078 + hem, -0.22);
    paint.moveTo(0.074, HIP);
    paint.lineTo(0.078 + hem, -0.22);
  });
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

function drawSuit(paint: Paint, { flower, light, skin, skinShade }: Posture, cloth: Cloth, neckwear: ManStyle["neckwear"]): void {
  const shirt = neckwear === "turtleneck" ? mix(cloth.shadow, KNIT, 0.6) : mix(SHIRT, light, 0.3);
  outlineBody(paint, HIP + 0.03, 0.006, 0);
  paint.fillStyle = drape(paint, cloth);
  paint.fill();
  modelBody(paint, cloth, { half: 0.115, top: -0.82, waist: -0.58, bottom: HIP });
  paint.fillStyle = css(shirt, 1);
  paint.beginPath();
  paint.moveTo(-0.034, -0.838);
  paint.quadraticCurveTo(0, -0.808, 0.034, -0.838);
  paint.lineTo(0.004, -0.625);
  paint.lineTo(-0.004, -0.625);
  paint.closePath();
  paint.fill();
  // Lapels, and the shade they throw.
  for (const side of [-1, 1]) {
    fold(paint, cloth.shadow, 0.006, 1, () => {
      paint.moveTo(side * 0.07, -0.758);
      paint.lineTo(side * 0.006, -0.618);
    });
    paint.fillStyle = css(mix(cloth.shadow, cloth.middle, side < 0 ? 0.62 : 0.4), 1);
    paint.beginPath();
    paint.moveTo(side * 0.034, -0.84);
    paint.lineTo(side * 0.068, -0.76);
    paint.lineTo(side * 0.052, -0.742);
    paint.lineTo(side * 0.062, -0.728);
    paint.lineTo(side * 0.003, -0.62);
    paint.closePath();
    paint.fill();
  }
  fold(paint, cloth.shadow, 0.0045, 0.9, () => {
    paint.moveTo(0.003, -0.62);
    paint.lineTo(0.008, HIP + 0.03);
  });
  if (neckwear === "bow_tie") {
    paint.fillStyle = BOW_TIE;
    paint.beginPath();
    paint.moveTo(0, -0.822);
    paint.lineTo(-0.028, -0.838);
    paint.lineTo(-0.028, -0.804);
    paint.lineTo(0.028, -0.838);
    paint.lineTo(0.028, -0.804);
    paint.closePath();
    paint.fill();
  } else if (neckwear === "turtleneck") {
    paint.fillStyle = css(mix(shirt, WHITE, 0.1), 1);
    paint.beginPath();
    paint.roundRect(-0.031, -0.861, 0.062, 0.03, 0.008);
    paint.fill();
  } else {
    paint.fillStyle = css(mix(skin, skinShade, 0.25), 1);
    paint.beginPath();
    paint.moveTo(-0.024, -0.842);
    paint.quadraticCurveTo(0, -0.82, 0.024, -0.842);
    paint.lineTo(0, -0.755);
    paint.closePath();
    paint.fill();
  }
  // A flower in the buttonhole.
  drawBlossom(paint, -0.074, -0.722, 0.011, flower);
}

interface ShirtStyle {
  /** How far down the buttons are open. */
  opensTo: number;
  hasBelt: boolean;
}

/** Some buttons open, and tucked into the trousers. */
function drawOpenShirt(paint: Paint, { skin, skinShade }: Posture, cloth: Cloth, { hasBelt, opensTo }: ShirtStyle): void {
  outlineBody(paint, HIP - 0.01, -0.006, 0);
  paint.fillStyle = drape(paint, cloth);
  paint.fill();
  modelBody(paint, cloth, { half: 0.11, top: -0.82, waist: -0.52, bottom: HIP });
  paint.fillStyle = css(mix(skin, skinShade, 0.25), 1);
  paint.beginPath();
  paint.moveTo(-0.03, -0.842);
  paint.quadraticCurveTo(0, -0.82, 0.03, -0.842);
  paint.lineTo(0, opensTo);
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
  fold(paint, cloth.shadow, 0.0045, 0.9, () => {
    paint.moveTo(0.001, opensTo);
    paint.lineTo(0.003, HIP - 0.01);
    paint.moveTo(-0.07, -0.66);
    paint.quadraticCurveTo(-0.055, -0.58, -0.062, -0.49);
    paint.moveTo(0.07, -0.66);
    paint.quadraticCurveTo(0.055, -0.58, 0.062, -0.49);
  });
  if (hasBelt) drawBelt(paint);
}

interface JacketStyle {
  tee: Color;
  hasZip: boolean;
}

/** Open over a tee, and a little longer than it. */
function drawJacket(paint: Paint, { light }: Posture, cloth: Cloth, { hasZip, tee }: JacketStyle): void {
  outlineBody(paint, HIP - 0.01, -0.006, 0);
  paint.fillStyle = css(mix(tee, light, 0.1), 1);
  paint.fill();
  modelBody(
    paint,
    { bright: mix(tee, light, 0.2), middle: mix(tee, NIGHT, 0.12), shadow: mix(tee, NIGHT, 0.62) },
    { half: 0.1, top: -0.82, waist: -0.52, bottom: HIP },
  );
  drawBelt(paint);
  const panels = drape(paint, { bright: mix(cloth.bright, cloth.middle, 0.35), middle: cloth.middle, shadow: cloth.shadow });
  for (const side of [-1, 1]) {
    paint.fillStyle = panels;
    paint.beginPath();
    paint.moveTo(side * 0.036, -0.842);
    paint.bezierCurveTo(side * 0.06, -0.815, side * 0.114, -0.815, side * 0.133, -0.775);
    paint.bezierCurveTo(side * 0.128, -0.68, side * 0.104, -0.62, side * 0.102, HIP + 0.02);
    paint.quadraticCurveTo(side * 0.07, HIP + 0.032, side * 0.042, HIP + 0.022);
    paint.bezierCurveTo(side * 0.046, -0.6, side * 0.03, -0.72, side * 0.036, -0.842);
    paint.fill();
    if (hasZip) {
      modelBody(paint, cloth, { half: 0.118, top: -0.81, waist: -0.6, bottom: HIP });
      paint.strokeStyle = ZIP;
      paint.lineWidth = 0.003;
      paint.beginPath();
      paint.moveTo(side * 0.039, -0.72);
      paint.quadraticCurveTo(side * 0.045, -0.6, side * 0.043, HIP + 0.02);
      paint.stroke();
    }
    // The collar folds outwards.
    paint.fillStyle = css(mix(cloth.shadow, cloth.middle, 0.45), 1);
    paint.beginPath();
    paint.moveTo(side * 0.032, -0.85);
    paint.lineTo(side * 0.074, -0.79);
    paint.lineTo(side * 0.036, -0.735);
    paint.closePath();
    paint.fill();
  }
}

function drawBelt(paint: Paint): void {
  paint.fillStyle = BELT;
  paint.fillRect(-0.088, HIP - 0.012, 0.176, 0.02);
  paint.fillStyle = BUCKLE;
  paint.fillRect(-0.013, HIP - 0.012, 0.026, 0.02);
}

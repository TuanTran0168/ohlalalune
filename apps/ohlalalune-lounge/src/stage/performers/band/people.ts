/** Who is in the house band. All of them are invented. */
import type { Paint } from "@/stage/drawing/brush";
import { css, mix } from "@/stage/drawing/color";
import { FULL_TURN } from "@/stage/drawing/numbers";
import type { Head, Look } from "@/stage/performers/face";
import { drawFullBeard, drawGoatee, drawRoundGlasses } from "@/stage/performers/faceDetails";
import { MAN_HAIR } from "@/stage/performers/manHair";
import { fold, inside, soft } from "@/stage/performers/modelling";
import { WOMAN_HAIR, type WomanHair } from "@/stage/performers/womanHair";

import type { Musician } from "./playing";

const MAN: Look = { jaw: 0.032, neck: 0.025, lips: [176, 108, 92], brow: 0.0082, lashes: 0.0038, hasMakeUp: false };
const WOMAN: Look = { jaw: 0.02, neck: 0.019, lips: [168, 52, 62], brow: 0.0046, lashes: 0.0058, hasMakeUp: true };

const withHair = ({ drawBehind, drawInFront }: WomanHair): Pick<Musician, "drawHair" | "drawHairBehind"> => ({
  drawHair: drawInFront,
  drawHairBehind: drawBehind,
});

/** A flat cap, pulled down to the brow. */
function drawCap(paint: Paint, head: Head): void {
  MAN_HAIR.short(paint, head);
  paint.fillStyle = css(mix([74, 62, 66], head.light, 0.12));
  paint.beginPath();
  paint.moveTo(-0.057, -0.104);
  paint.bezierCurveTo(-0.07, -0.176, 0.07, -0.176, 0.057, -0.104);
  paint.quadraticCurveTo(0, -0.122, -0.057, -0.104);
  paint.fill();
  inside(paint, () => {
    soft(paint, -0.018, -0.148, 0.034, 0.016, mix([150, 130, 132], head.light, 0.3), 0.55);
    fold(paint, [28, 20, 24], 0.003, 0.8, () => {
      paint.moveTo(0.004, -0.158);
      paint.quadraticCurveTo(0.03, -0.14, 0.046, -0.108);
    });
  });
  paint.fillStyle = css([34, 26, 30]);
  paint.beginPath();
  paint.ellipse(-0.008, -0.107, 0.05, 0.0085, 0.02, 0, FULL_TURN);
  paint.fill();
}

export const PIANIST: Musician = {
  outfit: "jacket",
  skin: [236, 190, 160],
  skinShade: [152, 88, 76],
  hair: [34, 22, 24],
  look: { ...MAN, jaw: 0.03, glasses: drawRoundGlasses },
  drawHair: MAN_HAIR.sideParted,
};
export const BASSIST: Musician = {
  outfit: "jacket",
  skin: [204, 146, 110],
  skinShade: [116, 64, 50],
  hair: [40, 27, 26],
  look: { ...MAN, jaw: 0.035, beard: drawFullBeard },
  drawHair: drawCap,
};
export const GUITARIST: Musician = {
  outfit: "waistcoat",
  skin: [220, 164, 128],
  skinShade: [132, 74, 58],
  hair: [56, 33, 26],
  look: { ...MAN, jaw: 0.028 },
  drawHair: MAN_HAIR.curly,
};
export const DRUMMER: Musician = {
  outfit: "tee",
  top: [44, 40, 52],
  skin: [188, 128, 94],
  skinShade: [104, 56, 44],
  hair: [28, 18, 19],
  look: { ...MAN, jaw: 0.034, beard: drawGoatee },
  drawHair: MAN_HAIR.bun,
};
export const SAXOPHONIST: Musician = {
  outfit: "jacket",
  skin: [232, 180, 150],
  skinShade: [148, 84, 72],
  hair: [176, 170, 176],
  look: MAN,
  drawHair: MAN_HAIR.sweptBack,
};
export const KEYBOARDIST: Musician = {
  outfit: "shirt",
  top: [222, 206, 188],
  skin: [240, 192, 164],
  skinShade: [158, 92, 80],
  hair: [34, 18, 22],
  look: WOMAN,
  ...withHair(WOMAN_HAIR.straight),
};
export const CAJONIST: Musician = {
  outfit: "shirt",
  top: [158, 74, 52],
  skin: [222, 166, 130],
  skinShade: [134, 76, 60],
  hair: [70, 36, 28],
  look: { ...WOMAN, jaw: 0.023, hasMakeUp: false },
  ...withHair(WOMAN_HAIR.bob),
};
export const ELECTRIC_GUITARIST: Musician = {
  outfit: "tee",
  top: [34, 30, 38],
  skin: [226, 172, 136],
  skinShade: [138, 80, 64],
  hair: [92, 48, 32],
  look: { ...WOMAN, lips: [150, 48, 58] },
  ...withHair(WOMAN_HAIR.wavy),
};
export const ELECTRIC_BASSIST: Musician = {
  outfit: "shirt",
  top: [74, 92, 84],
  skin: [214, 156, 120],
  skinShade: [126, 70, 54],
  hair: [30, 22, 24],
  look: { ...MAN, jaw: 0.033, beard: drawGoatee },
  drawHair: MAN_HAIR.short,
};
export const TRUMPETER: Musician = {
  outfit: "jacket",
  skin: [176, 116, 84],
  skinShade: [96, 50, 40],
  hair: [24, 17, 18],
  look: { ...MAN, jaw: 0.034 },
  drawHair: drawCap,
};
export const VIOLINIST: Musician = {
  outfit: "tee",
  top: [96, 26, 44],
  skin: [242, 198, 170],
  skinShade: [160, 96, 84],
  hair: [40, 22, 24],
  look: WOMAN,
  ...withHair(WOMAN_HAIR.swept),
};

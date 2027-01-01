/** Who is in the house band. All of them are invented. */
import type { Paint } from "@/stage/drawing/brush";
import { type Color, css, mix } from "@/stage/drawing/color";
import { FULL_TURN } from "@/stage/drawing/numbers";
import type { Complexion, Head, Look } from "@/stage/performers/face";
import { drawFullBeard, drawGoatee, drawRoundGlasses } from "@/stage/performers/faceDetails";
import { MAN_HAIR } from "@/stage/performers/manHair";
import { fold, inside, soft } from "@/stage/performers/modelling";
import { underLight } from "@/stage/performers/singerParts";
import { drawHeaddress, WOMAN_HAIR, type WomanHair } from "@/stage/performers/womanHair";

import type { MusicianKey, Occasion } from "./lineUps";
import type { Clothes, Musician } from "./playing";

const MAN: Look = { jaw: 0.032, neck: 0.025, lips: [176, 108, 92], brow: 0.0082, lashes: 0.0038, hasMakeUp: false };
const WOMAN: Look = { jaw: 0.02, neck: 0.019, lips: [168, 52, 62], brow: 0.0046, lashes: 0.0058, hasMakeUp: true };

/** Somebody of the house band, with something to wear for every kind of evening. */
interface Person extends Complexion, Pick<Musician, "drawHair" | "drawHairBehind"> {
  look: Look;
  /** An evening without clothes of its own is played in those of the house. */
  clothes: Partial<Record<Occasion, Clothes>> & { house: Clothes };
}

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

const TUXEDO: Clothes = { outfit: "jacket" };
const JEANS: Color = [58, 74, 108];
const BLACK_JEANS: Color = [34, 30, 38];
const SILK_TROUSERS: Color = [226, 214, 202];

const openJacket = (top: Color, trousers = JEANS): Clothes => ({ outfit: "open_jacket", top, trousers });
const velvetJacket = (top: Color): Clothes => ({ outfit: "jacket", top });
const aoDai = (top: Color): Clothes => ({ outfit: "ao_dai", top, trousers: SILK_TROUSERS });

/** A wide ring of wound silk, worn with an ao dai on festive days. */
const withHeaddress = (clothes: Clothes, { drawBehind, drawInFront }: WomanHair, silk: Color): Clothes => ({
  ...clothes,
  drawHair: drawInFront,
  drawHairBehind(paint, head) {
    const night: Color = [24, 10, 16];
    drawHeaddress(
      paint,
      underLight({ bright: silk, middle: mix(silk, night, 0.35), shadow: mix(silk, night, 0.72) }, head.light),
    );
    drawBehind(paint, head);
  },
});

const PEOPLE: Record<MusicianKey, Person> = {
  pianist: {
    skin: [236, 190, 160],
    skinShade: [152, 88, 76],
    hair: [34, 22, 24],
    look: { ...MAN, jaw: 0.03, glasses: drawRoundGlasses },
    drawHair: MAN_HAIR.sideParted,
    clothes: {
      house: { outfit: "turtleneck", top: [62, 58, 76] },
      evening: TUXEDO,
    },
  },
  bassist: {
    skin: [204, 146, 110],
    skinShade: [116, 64, 50],
    hair: [40, 27, 26],
    look: { ...MAN, jaw: 0.035, beard: drawFullBeard },
    drawHair: MAN_HAIR.short,
    clothes: {
      house: { outfit: "waistcoat", drawHair: drawCap },
      evening: TUXEDO,
      heritage: aoDai([40, 66, 96]),
    },
  },
  guitarist: {
    skin: [220, 164, 128],
    skinShade: [132, 74, 58],
    hair: [56, 33, 26],
    look: { ...MAN, jaw: 0.028 },
    drawHair: MAN_HAIR.curly,
    clothes: {
      house: { outfit: "waistcoat", top: [112, 74, 48] },
      evening: velvetJacket([34, 58, 92]),
      street: openJacket([84, 112, 148], BLACK_JEANS),
      heritage: aoDai([66, 98, 78]),
    },
  },
  drummer: {
    skin: [188, 128, 94],
    skinShade: [104, 56, 44],
    hair: [28, 18, 19],
    look: { ...MAN, jaw: 0.034, beard: drawGoatee },
    drawHair: MAN_HAIR.bun,
    clothes: {
      house: { outfit: "shirt", top: [148, 92, 52] },
      evening: { outfit: "waistcoat" },
      street: { outfit: "tee", top: [44, 40, 52] },
    },
  },
  saxophonist: {
    skin: [232, 180, 150],
    skinShade: [148, 84, 72],
    hair: [176, 170, 176],
    look: MAN,
    drawHair: MAN_HAIR.sweptBack,
    clothes: {
      house: { outfit: "jacket", top: [104, 32, 46] },
      evening: velvetJacket([28, 88, 92]),
      street: openJacket([62, 46, 44], BLACK_JEANS),
    },
  },
  keyboardist: {
    skin: [240, 192, 164],
    skinShade: [158, 92, 80],
    hair: [34, 18, 22],
    look: WOMAN,
    ...withHair(WOMAN_HAIR.straight),
    clothes: {
      house: { outfit: "shirt", top: [222, 206, 188] },
      street: openJacket([212, 178, 142]),
    },
  },
  cajonist: {
    skin: [222, 166, 130],
    skinShade: [134, 76, 60],
    hair: [70, 36, 28],
    look: { ...WOMAN, jaw: 0.023, hasMakeUp: false },
    ...withHair(WOMAN_HAIR.bob),
    clothes: {
      house: { outfit: "shirt", top: [158, 74, 52] },
      street: { outfit: "tee", top: [206, 158, 64], trousers: JEANS },
    },
  },
  electric_guitarist: {
    skin: [226, 172, 136],
    skinShade: [138, 80, 64],
    hair: [92, 48, 32],
    look: { ...WOMAN, lips: [150, 48, 58] },
    ...withHair(WOMAN_HAIR.wavy),
    clothes: {
      house: { outfit: "tee", top: [34, 30, 38] },
      evening: { outfit: "sleeveless", top: [122, 30, 54] },
      street: openJacket([40, 34, 42], BLACK_JEANS),
    },
  },
  electric_bassist: {
    skin: [214, 156, 120],
    skinShade: [126, 70, 54],
    hair: [30, 22, 24],
    look: { ...MAN, jaw: 0.033, beard: drawGoatee },
    drawHair: MAN_HAIR.short,
    clothes: {
      house: { outfit: "turtleneck", top: [188, 168, 138] },
      street: { outfit: "shirt", top: [74, 92, 84], trousers: JEANS },
    },
  },
  trumpeter: {
    skin: [176, 116, 84],
    skinShade: [96, 50, 40],
    hair: [24, 17, 18],
    look: { ...MAN, jaw: 0.034 },
    drawHair: drawCap,
    clothes: { house: { outfit: "waistcoat", top: [92, 78, 60] } },
  },
  violinist: {
    skin: [242, 198, 170],
    skinShade: [160, 96, 84],
    hair: [40, 22, 24],
    look: WOMAN,
    ...withHair(WOMAN_HAIR.swept),
    clothes: {
      house: { outfit: "shirt", top: [214, 176, 168] },
      evening: { outfit: "sleeveless", top: [26, 92, 78] },
    },
  },
  cellist: {
    skin: [198, 138, 104],
    skinShade: [112, 62, 50],
    hair: [30, 18, 20],
    look: { ...WOMAN, jaw: 0.022, lips: [150, 42, 56] },
    ...withHair(WOMAN_HAIR.curly),
    clothes: { house: { outfit: "sleeveless", top: [62, 40, 92] } },
  },
  accordionist: {
    skin: [238, 190, 162],
    skinShade: [154, 90, 78],
    hair: [120, 72, 44],
    look: { ...MAN, jaw: 0.03, beard: drawGoatee },
    drawHair: drawCap,
    clothes: { house: openJacket([128, 76, 46]) },
  },
  zither_player: {
    skin: [244, 202, 174],
    skinShade: [162, 98, 86],
    hair: [26, 15, 18],
    look: WOMAN,
    ...withHair(WOMAN_HAIR.swept),
    clothes: { house: withHeaddress(aoDai([206, 44, 92]), WOMAN_HAIR.swept, [226, 168, 78]) },
  },
  flutist: {
    skin: [226, 172, 138],
    skinShade: [138, 80, 66],
    hair: [30, 20, 22],
    look: { ...MAN, jaw: 0.029 },
    drawHair: MAN_HAIR.sideParted,
    clothes: { house: aoDai([104, 54, 128]) },
  },
};

/** This musician, dressed for this kind of evening. */
export function dressed(key: MusicianKey, occasion: Occasion): Musician {
  const { clothes, ...person } = PEOPLE[key];
  return { ...person, ...(clothes[occasion] ?? clothes.house) };
}

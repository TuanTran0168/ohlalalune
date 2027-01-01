import type { Paint } from "@/stage/drawing/brush";

import type { Costume, Cut } from "./costumes";
import type { Complexion, Look } from "./face";
import { drawFullBeard, drawGoatee, drawRoundGlasses } from "./faceDetails";
import { drawMan, type ManStyle } from "./man";
import { type DrawManHair, MAN_HAIR } from "./manHair";
import type { SingerKey } from "./singerKey";
import type { Posture } from "./singerParts";
import type { Manner } from "./singingGestures";
import { drawWoman, type WomanStyle } from "./woman";
import { WOMAN_HAIR } from "./womanHair";

/** Somebody invented by the house. Nobody here is drawn after a real person. */
export interface Character extends Complexion {
  /** Shares of the usual height and width. */
  height: number;
  breadth: number;
  manner: Manner;
  /** How much of the usual sway they have. */
  liveliness: number;
  draw(paint: Paint, posture: Posture, costume: Costume): void;
}

type Body = Omit<Character, "draw">;

const woman = (body: Body, style: WomanStyle): Character => ({
  ...body,
  draw: (paint, posture, costume) => drawWoman(paint, posture, costume, style),
});
const man = (body: Body, style: ManStyle): Character => ({
  ...body,
  draw: (paint, posture, costume) => drawMan(paint, posture, costume, style),
});

const always = <Hair>(hair: Hair): Record<Cut, Hair> => ({
  ao_dai: hair,
  formal: hair,
  casual: hair,
  silk: hair,
  street: hair,
});
/** The turban belongs to the ao dai. */
const withTurban = (hair: DrawManHair): Record<Cut, DrawManHair> => ({ ...always(hair), ao_dai: MAN_HAIR.turban });

const FAIR = { skin: [240, 194, 165], skinShade: [158, 92, 80] } satisfies Partial<Complexion>;
const WARM = { skin: [236, 184, 152], skinShade: [150, 82, 70] } satisfies Partial<Complexion>;
const TANNED = { skin: [212, 154, 116], skinShade: [124, 68, 52] } satisfies Partial<Complexion>;
const BROWN = { skin: [184, 124, 90], skinShade: [102, 54, 42] } satisfies Partial<Complexion>;

const WOMAN_FACE: Look = { jaw: 0.018, neck: 0.019, lips: [179, 38, 63], brow: 0.0045, lashes: 0.0065, hasMakeUp: true };
const MAN_FACE: Look = { jaw: 0.032, neck: 0.025, lips: [181, 112, 95], brow: 0.0085, lashes: 0.0038, hasMakeUp: false };

/** Everybody who can sing here. A new one is one entry, and a key in `contracts/singers.json`. */
export const CAST: Record<SingerKey, Character> = {
  woman: woman(
    { ...WARM, hair: [30, 14, 18], height: 1, breadth: 1, manner: "heartfelt", liveliness: 1 },
    {
      face: WOMAN_FACE,
      formal: "gown",
      hair: {
        ao_dai: WOMAN_HAIR.straight,
        formal: WOMAN_HAIR.swept,
        casual: WOMAN_HAIR.wavy,
        silk: WOMAN_HAIR.wavy,
        street: WOMAN_HAIR.straight,
      },
    },
  ),
  woman_bob: woman(
    { ...FAIR, hair: [78, 34, 26], height: 0.97, breadth: 1, manner: "cool", liveliness: 0.8 },
    { face: { ...WOMAN_FACE, jaw: 0.022, lips: [140, 29, 58] }, formal: "trouser_suit", hair: always(WOMAN_HAIR.bob) },
  ),
  woman_braid: woman(
    { ...TANNED, hair: [24, 15, 16], height: 0.94, breadth: 0.98, manner: "shy", liveliness: 0.7 },
    { face: { ...WOMAN_FACE, jaw: 0.021, lips: [192, 90, 85], lashes: 0.0052 }, formal: "gown", hair: always(WOMAN_HAIR.braid) },
  ),
  woman_curly: woman(
    { ...BROWN, hair: [44, 24, 20], height: 1, breadth: 1.1, manner: "grand", liveliness: 1.3 },
    { face: { ...WOMAN_FACE, jaw: 0.024, neck: 0.021, lips: [163, 40, 58] }, formal: "gown", hair: always(WOMAN_HAIR.curly) },
  ),
  man: man(
    { ...WARM, hair: [30, 14, 18], height: 1, breadth: 1, manner: "heartfelt", liveliness: 0.9 },
    { face: MAN_FACE, neckwear: "bow_tie", casual: "open_shirt", hair: withTurban(MAN_HAIR.short) },
  ),
  man_curly: man(
    { ...TANNED, hair: [62, 36, 26], height: 1.02, breadth: 0.94, manner: "playful", liveliness: 1.35 },
    {
      face: { ...MAN_FACE, jaw: 0.027, neck: 0.023 },
      neckwear: "open_collar",
      casual: "open_shirt",
      hair: always(MAN_HAIR.curly),
    },
  ),
  man_glasses: man(
    { ...FAIR, hair: [34, 22, 22], height: 0.96, breadth: 1.12, manner: "shy", liveliness: 0.75 },
    {
      face: { ...MAN_FACE, jaw: 0.037, neck: 0.027, glasses: drawRoundGlasses },
      neckwear: "turtleneck",
      casual: "jacket",
      hair: always(MAN_HAIR.sideParted),
    },
  ),
  man_bun: man(
    { ...BROWN, hair: [26, 17, 17], height: 1.03, breadth: 1.06, manner: "cool", liveliness: 1.1 },
    {
      face: { ...MAN_FACE, jaw: 0.034, beard: drawFullBeard },
      neckwear: "open_collar",
      casual: "jacket",
      hair: always(MAN_HAIR.bun),
    },
  ),
  man_silver: man(
    { ...WARM, hair: [196, 192, 196], height: 0.98, breadth: 1.04, manner: "grand", liveliness: 0.85 },
    { face: { ...MAN_FACE, beard: drawGoatee }, neckwear: "bow_tie", casual: "open_shirt", hair: withTurban(MAN_HAIR.sweptBack) },
  ),
};

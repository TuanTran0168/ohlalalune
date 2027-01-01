import { type Color, css, mix } from "@/stage/drawing/color";
import { gougeGrain, onceNeeded, woodGrain } from "@/stage/drawing/grains";
import { type Ink, printWith } from "@/stage/drawing/inks";
import { createRandom } from "@/stage/drawing/random";
import type { Canvas } from "@/stage/sceneries/scenery";

import { drawTray, drawWarmth, PAINTED_MOON, paintDisc } from "./parts";
import type { StageTheme, StillLayer } from "./theme";

const BLACK: Color = [10, 20, 23];
const NIGHT: Color = [20, 39, 44];
const TEAL: Color = [32, 78, 84];
const DEEP_TEAL: Color = [21, 51, 57];
const ORANGE: Color = [229, 87, 46];
const CREAM: Color = [240, 229, 207];

const inks = onceNeeded((): readonly Ink[] => [
  { upTo: 0.36, warm: BLACK, cold: BLACK, grain: woodGrain() },
  { upTo: 0.68, warm: [38, 32, 32], cold: NIGHT, grain: woodGrain() },
  { upTo: 0.86, warm: [110, 48, 34], cold: TEAL, grain: woodGrain() },
  { upTo: 0.955, from: 34, warm: ORANGE, cold: [96, 146, 142], grain: woodGrain() },
  { upTo: 1, from: 84, warm: CREAM, cold: CREAM, grain: woodGrain() },
]);
const GOUGED = 12;

const finish = ({ canvas }: StillLayer) => printWith(inks(), canvas, { grain: gougeGrain(), reach: GOUGED });

/** The lamps make it brighter. */
const MOONLIT_PAPER: Color = [222, 208, 182];
const CUTS = 64;
const CUTS_SEED = 67;
/** The cuts begin here, as a share of the radius from the middle, and grow closer further down. */
const CUTS_FROM = -0.12;

/** Long cuts across the lower half, like water or thin clouds in front of it. */
function paintCarvedMoon(canvas: Canvas): void {
  const { paint } = canvas;
  const random = createRandom(CUTS_SEED);
  paintDisc(canvas, css(MOONLIT_PAPER), (x, y, radius) => {
    paint.fillStyle = css(NIGHT);
    paint.beginPath();
    for (let cut = 0; cut < CUTS; cut += 1) {
      const depth = Math.sqrt((cut + random()) / CUTS);
      const middleY = y + radius * (CUTS_FROM + (1 - CUTS_FROM) * depth);
      const middleX = x + radius * (random() * 2 - 1) * 0.95;
      const half = radius * (0.1 + random() * 0.34);
      const thick = radius * (0.006 + depth * 0.02 * random());
      paint.moveTo(middleX - half, middleY);
      paint.quadraticCurveTo(middleX, middleY - thick * 2, middleX + half, middleY);
      paint.quadraticCurveTo(middleX, middleY + thick * 2, middleX - half, middleY);
    }
    paint.fill();
  });
}

const toneOf = (light: Color): Color => mix(light, [247, 190, 140], 0.72);

/** A woodcut: deep green, cream and one orange, with the marks of the gouge left in. */
export const woodcut: StageTheme = {
  hasButtonsInLamplight: false,
  finishBackdrop: finish,
  finishHanging: finish,
  finishFront: finish,
  wallAtNight: [84, 38, 30],
  audienceShade: { color: [16, 34, 38], strength: 0.66 },
  moon: { isEverywhere: true, brightness: PAINTED_MOON, paint: paintCarvedMoon },
  drawFloor: drawTray({ top: TEAL, rim: DEEP_TEAL, spot: CREAM, dark: BLACK }),
  drawLamps: drawWarmth(TEAL, 0.16),
  haze: 0,
  toneOf,
  dress: (costume) => ({ ...costume, fabric: "carved" }),
  singer: { edge: { color: CREAM, strength: 0.9, width: 1 } },
  band: { tint: { color: BLACK, strength: 0.6 }, edge: { color: CREAM, strength: 0.95, width: 1.3 } },
};

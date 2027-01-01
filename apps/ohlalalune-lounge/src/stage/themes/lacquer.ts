import { type Color, css, mix } from "@/stage/drawing/color";
import { asTexture, LEAVES_ACROSS, leafGrain, onceNeeded, rubbedGrain, shellGrain } from "@/stage/drawing/grains";
import { GRAIN_SIZE, type Ink, printWith } from "@/stage/drawing/inks";
import { houseMoonAt } from "@/stage/room/houseMoon";
import type { Canvas } from "@/stage/sceneries/scenery";

import { drawTray, drawWarmth, PAINTED_MOON, paintDisc } from "./parts";
import type { StageTheme, StillLayer } from "./theme";

const BLACK: Color = [18, 7, 9];
const COCKROACH_BROWN: Color = [44, 15, 14];
const DEEP_VERMILION: Color = [98, 23, 20];
const VERMILION: Color = [166, 38, 28];
const LEAF_GREEN: Color = [30, 66, 56];
const GOLD: Color = [214, 158, 62];
const PALE_GOLD: Color = [238, 203, 122];
const EGGSHELL: Color = [243, 229, 201];

const inks = onceNeeded((): readonly Ink[] => [
  { upTo: 0.4, warm: BLACK, cold: [9, 14, 16], grain: rubbedGrain() },
  { upTo: 0.66, warm: COCKROACH_BROWN, cold: [14, 32, 31], grain: rubbedGrain() },
  { upTo: 0.84, warm: DEEP_VERMILION, cold: LEAF_GREEN, grain: rubbedGrain() },
  { upTo: 0.94, from: 34, warm: VERMILION, cold: [70, 108, 84], grain: rubbedGrain() },
  { upTo: 0.985, from: 80, warm: GOLD, cold: GOLD, grain: leafGrain() },
  { upTo: 1, from: 130, warm: EGGSHELL, cold: EGGSHELL, grain: shellGrain() },
]);

/** What lies between the leaves of gold. */
const leafTexture = onceNeeded(() => asTexture(leafGrain(), [104, 50, 12]));
const LEAVES_ON_MOON = 9;

const finish = ({ canvas }: StillLayer) => printWith(inks(), canvas);

function paintGoldenMoon(canvas: Canvas): void {
  const { layout, paint } = canvas;
  const { radius: half, x: middleX, y: middleY } = houseMoonAt(layout);
  const tone = paint.createLinearGradient(middleX - half, middleY - half, middleX + half, middleY + half);
  tone.addColorStop(0, css(PALE_GOLD));
  tone.addColorStop(0.6, css(GOLD));
  tone.addColorStop(1, css([186, 122, 40]));
  paintDisc(canvas, tone, (x, y, radius) => {
    const leaves = paint.createPattern(leafTexture(), "repeat");
    if (!leaves) return;
    // Whole leaves, as many on a phone as on a wall.
    leaves.setTransform(new DOMMatrix().scale((radius * 2 * LEAVES_ACROSS) / (GRAIN_SIZE * LEAVES_ON_MOON)));
    paint.fillStyle = leaves;
    paint.fillRect(x - radius, y - radius, radius * 2, radius * 2);
  });
}

/** Light is gold here, whatever colour the lamp has. */
const toneOf = (light: Color): Color => mix(light, GOLD, 0.82);

/** Lacquer, as on a painted tray: black and vermilion, leaves of gold, and a dress of crushed eggshell. */
export const lacquer: StageTheme = {
  hasButtonsInLamplight: false,
  finishBackdrop: finish,
  finishHanging: finish,
  finishFront: finish,
  wallAtNight: COCKROACH_BROWN,
  audienceShade: { color: [30, 9, 10], strength: 0.62 },
  moon: { isEverywhere: true, brightness: PAINTED_MOON, paint: paintGoldenMoon },
  drawFloor: drawTray({ top: VERMILION, rim: DEEP_VERMILION, spot: GOLD, dark: [26, 8, 10] }),
  drawLamps: drawWarmth(VERMILION, 0.24),
  haze: 0,
  toneOf,
  dress: (costume) => ({ ...costume, fabric: "eggshell" }),
  singer: { edge: { color: PALE_GOLD, strength: 0.9, width: 1 } },
  band: { tint: { color: BLACK, strength: 0.64 }, edge: { color: GOLD, strength: 1, width: 1.5 } },
};

import { type Color, css, mix } from "@/stage/drawing/color";
import { asTexture, LEAVES_ACROSS, leafGrain, onceNeeded, rubbedGrain, shellGrain } from "@/stage/drawing/grains";
import { GRAIN_SIZE, type Ink, printWith } from "@/stage/drawing/inks";
import { FULL_TURN } from "@/stage/drawing/numbers";
import type { Frame } from "@/stage/room/frame";
import { houseMoonAt } from "@/stage/room/houseMoon";
import { floorEdge, SINGER_IN_FRONT } from "@/stage/room/stageFloor";
import type { Canvas } from "@/stage/sceneries/scenery";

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

function paintGoldenMoon({ layout, paint }: Canvas): void {
  const { radius, x, y } = houseMoonAt(layout);
  const tone = paint.createLinearGradient(x - radius, y - radius, x + radius, y + radius);
  tone.addColorStop(0, css(PALE_GOLD));
  tone.addColorStop(0.6, css(GOLD));
  tone.addColorStop(1, css([186, 122, 40]));
  paint.fillStyle = tone;
  paint.beginPath();
  paint.arc(x, y, radius, 0, FULL_TURN);
  paint.fill();
  const leaves = paint.createPattern(leafTexture(), "repeat");
  if (!leaves) return;
  // Whole leaves, as many on a phone as on a wall.
  leaves.setTransform(new DOMMatrix().scale((radius * 2 * LEAVES_ACROSS) / (GRAIN_SIZE * LEAVES_ON_MOON)));
  paint.fillStyle = leaves;
  paint.fill();
}

const ARCHED = 0.028;
const DARK_FLOOR: Color = [26, 8, 10];

/** A red tray that curves towards the guests, with a leaf of gold where the singer stands. */
function drawTray({ brush, layout, mood, places }: Frame): void {
  const { paint } = brush;
  const { centerX, stageY, usable, width } = layout;
  const edge = floorEdge(layout);
  const light = 0.16 + 0.84 * mood.stage;
  const arch = (y: number, rise: number) => {
    paint.beginPath();
    paint.moveTo(0, y + rise);
    paint.quadraticCurveTo(centerX, y - rise, width, y + rise);
    paint.lineTo(width, edge + 2);
    paint.lineTo(0, edge + 2);
    paint.closePath();
    paint.fill();
  };
  paint.fillStyle = css(mix(DARK_FLOOR, VERMILION, light));
  arch(stageY - usable * 0.052, usable * ARCHED);
  paint.fillStyle = css(mix(DARK_FLOOR, DEEP_VERMILION, light));
  arch(stageY + usable * 0.045, usable * ARCHED * 0.5);
  if (!places.singer) return;
  const { size, x } = places.singer;
  paint.globalAlpha = mood.spot * mood.singer;
  paint.fillStyle = css(GOLD);
  paint.beginPath();
  paint.ellipse(x, stageY + usable * SINGER_IN_FRONT, size * 0.42, usable * 0.018, 0, 0, FULL_TURN);
  paint.fill();
  paint.globalAlpha = 1;
}

/** Light is gold here, whatever colour the lamp has. */
const toneOf = (light: Color): Color => mix(light, GOLD, 0.82);

/** Lacquer, as on a painted tray: black and vermilion, leaves of gold, and a dress of crushed eggshell. */
export const lacquer: StageTheme = {
  finishBackdrop: finish,
  finishHanging: finish,
  finishFront: finish,
  wallAtNight: COCKROACH_BROWN,
  audienceShade: { color: [30, 9, 10], strength: 0.62 },
  moon: { isEverywhere: true, brightness: 1, paint: paintGoldenMoon },
  drawFloor: drawTray,
  drawLamps: ({ brush, layout, mood }: Frame) => {
    const { centerX, singerSize, stageY } = layout;
    brush.addLight(() =>
      brush.glow(centerX, stageY - singerSize * 0.6, singerSize * 1.9, singerSize * 1.5, VERMILION, 0.24 * mood.stage),
    );
  },
  haze: 0,
  toneOf,
  dress: (costume) => ({ ...costume, fabric: "eggshell" }),
  singer: { edge: { color: PALE_GOLD, strength: 0.9, width: 1 } },
  band: { tint: { color: BLACK, strength: 0.64 }, edge: { color: GOLD, strength: 1, width: 1.5 } },
};

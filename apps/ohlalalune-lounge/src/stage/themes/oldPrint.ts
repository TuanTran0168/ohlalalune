import { type Color, css, mix } from "@/stage/drawing/color";
import { dotGrain, onceNeeded, paperGrain } from "@/stage/drawing/grains";
import { type Ink, printWith } from "@/stage/drawing/inks";
import { FULL_TURN } from "@/stage/drawing/numbers";
import type { Canvas } from "@/stage/sceneries/scenery";

import { drawTray, drawWarmth, PAINTED_MOON, paintDisc } from "./parts";
import type { StageTheme, StillLayer } from "./theme";

const NIGHT: Color = [24, 17, 50];
const VIOLET: Color = [55, 42, 100];
const PLUM: Color = [112, 44, 92];
const ORANGE: Color = [238, 92, 52];
const RUST: Color = [200, 66, 42];
const TEAL: Color = [32, 110, 106];
const YELLOW: Color = [242, 181, 66];
const CREAM: Color = [246, 233, 210];

const inks = onceNeeded((): readonly Ink[] => [
  { upTo: 0.34, warm: NIGHT, cold: NIGHT, grain: paperGrain() },
  { upTo: 0.68, warm: VIOLET, cold: VIOLET, grain: paperGrain() },
  { upTo: 0.85, warm: PLUM, cold: [44, 72, 122], grain: paperGrain() },
  { upTo: 0.94, from: 34, warm: ORANGE, cold: TEAL, grain: paperGrain() },
  { upTo: 0.985, from: 80, warm: YELLOW, cold: YELLOW, grain: paperGrain() },
  { upTo: 1, from: 130, warm: CREAM, cold: CREAM, grain: paperGrain() },
]);
/** Over so many shades one ink gives way to the next in dots. */
const DOTTED = 11;

const finish = ({ canvas }: StillLayer) => printWith(inks(), canvas, { grain: dotGrain(), reach: DOTTED });

const DOTS_ON_MOON = 46;
/** Above this, as a share of the radius, the moon is plain. */
const DOTS_FROM = -0.05;

/** Yellow above and orange below, and only dots between them. */
function paintDottedMoon(canvas: Canvas): void {
  const { paint } = canvas;
  paintDisc(canvas, css(YELLOW), (x, y, radius) => {
    const pitch = (radius * 2) / DOTS_ON_MOON;
    paint.fillStyle = css(ORANGE);
    paint.beginPath();
    for (let row = 0; row * pitch * 0.5 < radius * (1 - DOTS_FROM); row += 1) {
      const below = radius * DOTS_FROM + row * pitch * 0.5;
      const size = pitch * 0.72 * Math.sqrt((below / radius - DOTS_FROM) / (1 - DOTS_FROM));
      for (let column = 0; column <= DOTS_ON_MOON; column += 1) {
        const across = -radius + (column + (row % 2) / 2) * pitch;
        paint.moveTo(x + across + size, y + below);
        paint.arc(x + across, y + below, size, 0, FULL_TURN);
      }
    }
    paint.fill();
  });
}

const toneOf = (light: Color): Color => mix(light, YELLOW, 0.72);

/** An old record sleeve: violet, orange and yellow, printed in dots on cheap paper. */
export const oldPrint: StageTheme = {
  hasButtonsInLamplight: false,
  finishBackdrop: finish,
  finishHanging: finish,
  finishFront: finish,
  wallAtNight: PLUM,
  audienceShade: { color: [28, 20, 60], strength: 0.66 },
  moon: { isEverywhere: true, brightness: PAINTED_MOON, paint: paintDottedMoon },
  drawFloor: drawTray({ top: ORANGE, rim: RUST, spot: YELLOW, dark: [34, 20, 52] }),
  drawLamps: drawWarmth(ORANGE, 0.14),
  haze: 0,
  toneOf,
  dress: (costume) => ({ ...costume, fabric: "dotted" }),
  singer: { edge: { color: CREAM, strength: 0.9, width: 1 } },
  band: { tint: { color: NIGHT, strength: 0.6 }, edge: { color: CREAM, strength: 0.95, width: 1.3 } },
};

import type { Paint } from "@/stage/drawing/brush";
import type { Color } from "@/stage/drawing/color";

import { drawFalling, hangAlong, paintBow, scaleOf } from "./pieces";
import type { Bulb, SeasonArt } from "./season";

interface Skin {
  light: string;
  middle: string;
  shade: string;
}

const ROSE: Skin = { light: "#ff9aa6", middle: "#d92f4b", shade: "#8a1230" };
const SKINS: readonly Skin[] = [
  ROSE,
  { light: "#ffe3e0", middle: "#f2a0a8", shade: "#b85a72" },
  { light: "#ffd9a8", middle: "#e87a5c", shade: "#9a3a34" },
];
/** Where the balloons float, in shares of the height, and how large they are. The last one is in front. */
const BALLOONS = [
  [-0.19, 0.27, 0.1],
  [0.2, 0.22, 0.105],
  [0.02, 0.12, 0.11],
  [-0.24, 0.47, 0.085],
  [0.23, 0.45, 0.09],
  [-0.05, 0.36, 0.13],
] as const;
const KNOT_HEIGHT = 0.2;
const WARM: Color = [255, 150, 130];
const PETAL: Color = [214, 62, 86];
const HEART_DISTANCE = 78;
const HEART_SIZE = 11;

export const valentine: SeasonArt = {
  /** Balloons tied to a present. */
  paintProp(paint, { ground, height, side, x }) {
    const sign = side === "left" ? 1 : -1;
    const top = ground - height;
    const knotY = ground - height * KNOT_HEIGHT;
    paint.strokeStyle = "#f3d9c499";
    paint.lineWidth = Math.max(1, height * 0.005);
    for (const [shiftX, shiftY] of BALLOONS) {
      const balloonX = x + sign * shiftX * height;
      paint.beginPath();
      paint.moveTo(balloonX, top + shiftY * height);
      paint.bezierCurveTo(balloonX, knotY - height * 0.25, x + sign * shiftX * height * 0.1, knotY - height * 0.2, x, knotY);
      paint.stroke();
    }
    BALLOONS.forEach(([shiftX, shiftY, size], index) => {
      const skin = SKINS[index % SKINS.length] ?? ROSE;
      paintHeart(paint, x + sign * shiftX * height, top + shiftY * height, size * height, skin);
    });
    paintPresent(paint, x, ground, height * KNOT_HEIGHT);
    return [{ x, y: top + height * 0.36, radius: height * 0.05, color: WARM }];
  },

  /** Paper hearts, with a small light after each second one. */
  paintGarland(paint, layout, random) {
    const scale = scaleOf(layout);
    const bulbs: Bulb[] = [];
    hangAlong(paint, layout, random, { distance: HEART_DISTANCE, size: HEART_SIZE, scale }, (x, y, size, index) => {
      paintHeart(paint, x, y, size, SKINS[index % SKINS.length] ?? ROSE);
      if (index % 2) bulbs.push({ x, y: y + size * 1.5, radius: 2.4 * scale, color: WARM });
    });
    return bulbs;
  },

  drawAir: (frame) => drawFalling(frame, PETAL, { size: 3.8, flatness: 0.6, speed: 0.02 }),
};

function paintHeart(paint: Paint, x: number, y: number, size: number, { light, middle, shade }: Skin): void {
  const skin = paint.createRadialGradient(x - size * 0.4, y - size * 0.45, 0, x, y, size * 1.5);
  skin.addColorStop(0, light);
  skin.addColorStop(0.45, middle);
  skin.addColorStop(1, shade);
  paint.fillStyle = skin;
  paint.beginPath();
  paint.moveTo(x, y + size);
  paint.bezierCurveTo(x - size * 1.5, y, x - size, y - size * 1.1, x, y - size * 0.4);
  paint.bezierCurveTo(x + size, y - size * 1.1, x + size * 1.5, y, x, y + size);
  paint.fill();
}

function paintPresent(paint: Paint, x: number, ground: number, height: number): void {
  const half = height * 0.62;
  const box = height * 0.82;
  const paper = paint.createLinearGradient(x - half, 0, x + half, 0);
  paper.addColorStop(0, "#f6e2d2");
  paper.addColorStop(1, "#c99f92");
  paint.fillStyle = paper;
  paint.fillRect(x - half, ground - box, half * 2, box);
  paint.fillStyle = "#00000022";
  paint.fillRect(x - half, ground - box * 0.76, half * 2, box * 0.05);
  paint.fillStyle = ROSE.middle;
  paint.fillRect(x - half * 0.14, ground - box, half * 0.28, box);
  paintBow(paint, x, ground - box, height * 0.34, ROSE.middle, ROSE.shade);
}

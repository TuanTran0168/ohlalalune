import type { Paint } from "@/stage/drawing/brush";
import type { Color } from "@/stage/drawing/color";
import type { Random } from "@/stage/drawing/random";

import { dot, drawFalling, scaleOf, traceStar } from "./pieces";
import type { Bulb, SeasonArt } from "./season";

const LIGHTS: readonly Color[] = [
  [255, 214, 140],
  [255, 110, 96],
  [130, 220, 150],
  [130, 180, 255],
];
const SNOW: Color = [240, 246, 255];
const TIERS = 4;
const GIFTS = [
  ["#a8293a", "#f3d9a0"],
  ["#2f6a57", "#f3e6d0"],
  ["#c98a3a", "#7a1f2c"],
] as const;
const SWAG_WIDTH = 210;

const pickLight = (index: number): Color => LIGHTS[index % LIGHTS.length] ?? SNOW;
const paintBulb = (paint: Paint, { color, radius, x, y }: Bulb) => dot(paint, x, y, radius, `rgb(${color.join()})`);

export const christmas: SeasonArt = {
  /** A fir with lights, and presents under it. */
  paintProp(paint, { ground, height, x }, random) {
    const width = height * 0.6;
    const top = ground - height;
    const trunk = height * 0.1;
    paint.fillStyle = "#4a2d1c";
    paint.fillRect(x - width * 0.05, ground - trunk, width * 0.1, trunk);
    const bulbs: Bulb[] = [];
    // From the lowest tier up, so that each one hangs over the one below.
    for (let tier = TIERS - 1; tier >= 0; tier -= 1) {
      const tierTop = top + height * (0.06 + tier * 0.17);
      const tierBottom = top + height * (0.36 + tier * 0.185);
      const half = (width / 2) * (0.46 + tier * 0.18);
      paintTier(paint, x, tierTop, tierBottom, half);
      const count = 3 + tier;
      for (let index = 0; index < count; index += 1) {
        const share = (index + 0.5) / count - 0.5;
        const depth = 0.62 + random() * 0.24;
        const bulb = {
          x: x + share * 2 * half * depth * 0.86,
          y: tierTop + (tierBottom - tierTop) * (depth + (0.25 - share * share) * 0.2),
          radius: height * 0.011,
          color: pickLight(index + tier),
        };
        paintBulb(paint, bulb);
        bulbs.push(bulb);
      }
    }
    const star = height * 0.07;
    paint.fillStyle = "#ffe29a";
    traceStar(paint, x, top + star * 0.7, star);
    paint.fill();
    bulbs.push({ x, y: top + star * 0.7, radius: star * 0.6, color: [255, 220, 140] });
    paintGifts(paint, x, ground, height, random);
    return bulbs;
  },

  /** Fir twigs in swags from one side to the other. */
  paintGarland(paint, layout, random) {
    const { width } = layout;
    const scale = scaleOf(layout);
    const bulbs: Bulb[] = [];
    const count = Math.max(2, Math.round(width / (SWAG_WIDTH * scale)));
    const swag = width / count;
    const sag = swag * 0.16;
    for (let index = 0; index < count; index += 1) {
      const start = index * swag;
      const steps = Math.round(swag / (7 * scale));
      for (let step = 0; step <= steps; step += 1) {
        const share = step / steps;
        const x = start + share * swag;
        const y = 4 * scale + 4 * sag * share * (1 - share);
        paint.strokeStyle = random() < 0.5 ? "#23503a" : "#326a4a";
        paint.lineWidth = 2 * scale;
        paint.beginPath();
        for (const lean of [-1, 1]) {
          paint.moveTo(x, y);
          paint.lineTo(x + lean * (4 + random() * 6) * scale, y + (3 + random() * 8) * scale);
        }
        paint.stroke();
        if (step % 6 !== 3) continue;
        const bulb = { x, y: y + 7 * scale, radius: 2.6 * scale, color: pickLight(index + step) };
        paintBulb(paint, bulb);
        bulbs.push(bulb);
      }
    }
    return bulbs;
  },

  drawAir: (frame) => drawFalling(frame, SNOW, { size: 2.6, flatness: 1, speed: 0.03 }),
};

function paintTier(paint: Paint, x: number, top: number, bottom: number, half: number): void {
  const green = paint.createLinearGradient(x - half, 0, x + half, 0);
  green.addColorStop(0, "#173d2c");
  green.addColorStop(0.45, "#3a7a55");
  green.addColorStop(1, "#143526");
  paint.fillStyle = green;
  paint.beginPath();
  paint.moveTo(x, top);
  const teeth = 6;
  paint.quadraticCurveTo(x + half * 0.35, top + (bottom - top) * 0.6, x + half, bottom);
  for (let tooth = 1; tooth <= teeth; tooth += 1) {
    const from = x + half - ((tooth - 0.5) / teeth) * half * 2;
    paint.quadraticCurveTo(from, bottom + half * 0.16, x + half - (tooth / teeth) * half * 2, bottom);
  }
  paint.quadraticCurveTo(x - half * 0.35, top + (bottom - top) * 0.6, x, top);
  paint.fill();
}

function paintGifts(paint: Paint, x: number, ground: number, height: number, random: Random): void {
  GIFTS.forEach(([paper, ribbon], index) => {
    const size = height * (0.11 + random() * 0.04);
    const left = x + (index - 1) * height * 0.17 - size / 2;
    paint.fillStyle = paper;
    paint.fillRect(left, ground - size * 0.8, size, size * 0.8);
    paint.fillStyle = ribbon;
    paint.fillRect(left + size * 0.42, ground - size * 0.8, size * 0.16, size * 0.8);
    paint.fillRect(left, ground - size * 0.5, size, size * 0.12);
  });
}

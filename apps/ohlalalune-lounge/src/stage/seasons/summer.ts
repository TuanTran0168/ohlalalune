import type { Paint } from "@/stage/drawing/brush";
import type { Color } from "@/stage/drawing/color";
import { FULL_TURN } from "@/stage/drawing/numbers";
import type { Random } from "@/stage/drawing/random";

import { dot, drawFalling, paintBlossom, reachIn, scaleOf } from "./pieces";
import type { SeasonArt } from "./season";

const STEM = "#4d7a4a";
const BARK = "#54392a";
/** The flowers that bloom when school is over. */
const FLAMES = ["#e8341f", "#ff5a2e", "#c9221c"] as const;
const FLAME_PETAL: Color = [236, 72, 44];
const JAR_SHARE = 0.34;
/** Lotus flowers in shares of the height: where, how large, and how far open. */
const LOTUSES = [
  [-0.17, 0.33, 0.1, 0.55],
  [0.03, 0.14, 0.135, 1],
  [0.2, 0.3, 0.11, 0.8],
] as const;
const PADS = [
  [-0.24, 0.49, 0.15, -0.25],
  [0.25, 0.5, 0.14, 0.3],
  [-0.06, 0.42, 0.12, 0.1],
] as const;
const BUD = [-0.05, 0.05, 0.045] as const;

export const summer: SeasonArt = {
  /** Lotus flowers in a brown glazed jar. */
  paintProp(paint, { ground, height, side, x }) {
    const sign = side === "left" ? 1 : -1;
    const top = ground - height;
    const mouth = ground - height * JAR_SHARE;
    const at = (shiftX: number, shiftY: number) => [x + sign * shiftX * height, top + shiftY * height] as const;
    paint.strokeStyle = STEM;
    paint.lineWidth = Math.max(1.5, height * 0.011);
    for (const [shiftX, shiftY] of [...PADS, ...LOTUSES, BUD]) {
      const [endX, endY] = at(shiftX, shiftY);
      paint.beginPath();
      paint.moveTo(x + sign * shiftX * height * 0.2, mouth);
      paint.quadraticCurveTo(x + sign * shiftX * height * 0.3, (mouth + endY) / 2, endX, endY);
      paint.stroke();
    }
    for (const [shiftX, shiftY, size, lean] of PADS) paintPad(paint, ...at(shiftX, shiftY), size * height, sign * lean);
    const [budX, budY] = at(BUD[0], BUD[1]);
    paintLotus(paint, budX, budY, BUD[2] * height * 1.4, 0.12);
    for (const [shiftX, shiftY, size, openness] of LOTUSES) paintLotus(paint, ...at(shiftX, shiftY), size * height, openness);
    paintJar(paint, x, ground, height * JAR_SHARE);
    return [];
  },

  /** Flamboyant trees reach in from both corners. */
  paintGarland(paint, layout, random) {
    const scale = scaleOf(layout);
    const tips: [number, number][] = [];
    reachIn(paint, layout, random, { color: BARK, scale }, (x, y) => tips.push([x, y]));
    for (const [x, y] of tips) paintFeather(paint, random, x, y, 26 * scale);
    for (const [x, y] of tips) {
      for (let flower = 0; flower < 4; flower += 1) {
        const flame = FLAMES[Math.floor(random() * FLAMES.length)] ?? FLAMES[0];
        const [shiftX, shiftY] = [(random() - 0.5) * 17 * scale, (random() - 0.5) * 11 * scale];
        paintBlossom(paint, x + shiftX, y + shiftY, (5 + random() * 2.5) * scale, flame, "#ffe08a", random() * FULL_TURN);
      }
    }
    return [];
  },

  drawAir: (frame) => drawFalling(frame, FLAME_PETAL, { size: 3.6, flatness: 0.6, speed: 0.022 }),
};

/** Petals stand around the heart; the more open, the wider they lean. */
function paintLotus(paint: Paint, x: number, y: number, size: number, openness: number): void {
  for (const [count, reach, spread] of [
    [7, 1, 1.25],
    [5, 0.94, 0.72],
    [3, 0.84, 0.3],
  ] as const) {
    for (let index = 0; index < count; index += 1) {
      // From both edges to the middle, so that the middle one lies over its neighbours.
      const fromEdge = Math.floor(index / 2) / (count - 1);
      const order = index % 2 ? 1 - fromEdge : fromEdge;
      const lean = (order * 2 - 1) * spread * openness;
      paintPetal(paint, x, y + size * 0.3, lean, size * reach);
    }
  }
}

function paintPetal(paint: Paint, x: number, y: number, lean: number, length: number): void {
  paint.save();
  paint.translate(x, y);
  paint.rotate(lean);
  const blush = paint.createLinearGradient(0, 0, 0, -length);
  blush.addColorStop(0, "#fff3ea");
  blush.addColorStop(0.55, "#f7b6c6");
  blush.addColorStop(1, "#d9597f");
  paint.fillStyle = blush;
  paint.strokeStyle = "#b8426a66";
  paint.lineWidth = Math.max(0.6, length * 0.015);
  paint.beginPath();
  paint.moveTo(0, 0);
  paint.bezierCurveTo(-length * 0.34, -length * 0.3, -length * 0.2, -length * 0.8, 0, -length);
  paint.bezierCurveTo(length * 0.2, -length * 0.8, length * 0.34, -length * 0.3, 0, 0);
  paint.fill();
  paint.stroke();
  paint.restore();
}

function paintPad(paint: Paint, x: number, y: number, size: number, lean: number): void {
  paint.save();
  paint.translate(x, y);
  paint.rotate(lean);
  const green = paint.createLinearGradient(0, -size * 0.4, 0, size * 0.4);
  green.addColorStop(0, "#7fae76");
  green.addColorStop(1, "#2f5c44");
  paint.fillStyle = green;
  paint.beginPath();
  paint.ellipse(0, 0, size, size * 0.42, 0, 0, FULL_TURN);
  paint.fill();
  paint.strokeStyle = "#cfe3b055";
  paint.lineWidth = Math.max(0.6, size * 0.02);
  paint.beginPath();
  for (let vein = 0; vein < 9; vein += 1) {
    const angle = (vein / 9) * FULL_TURN;
    paint.moveTo(0, 0);
    paint.lineTo(Math.cos(angle) * size * 0.9, Math.sin(angle) * size * 0.37);
  }
  paint.stroke();
  paint.restore();
}

function paintJar(paint: Paint, x: number, ground: number, height: number): void {
  const half = height * 0.5;
  const glaze = paint.createLinearGradient(x - half, 0, x + half, 0);
  glaze.addColorStop(0, "#3c2116");
  glaze.addColorStop(0.36, "#b0693a");
  glaze.addColorStop(0.5, "#8a4d2b");
  glaze.addColorStop(1, "#2c170f");
  paint.fillStyle = glaze;
  paint.beginPath();
  paint.moveTo(x - half * 0.56, ground - height);
  paint.lineTo(x + half * 0.56, ground - height);
  paint.bezierCurveTo(
    x + half * 0.5,
    ground - height * 0.86,
    x + half * 1.15,
    ground - height * 0.8,
    x + half,
    ground - height * 0.5,
  );
  paint.quadraticCurveTo(x + half * 0.9, ground - height * 0.15, x + half * 0.56, ground);
  paint.lineTo(x - half * 0.56, ground);
  paint.quadraticCurveTo(x - half * 0.9, ground - height * 0.15, x - half, ground - height * 0.5);
  paint.bezierCurveTo(
    x - half * 1.15,
    ground - height * 0.8,
    x - half * 0.5,
    ground - height * 0.86,
    x - half * 0.56,
    ground - height,
  );
  paint.fill();
  paint.fillStyle = "#d9905a";
  paint.fillRect(x - half * 0.62, ground - height * 1.02, half * 1.24, height * 0.06);
}

/** A leaf like a feather, with small leaves on both sides. */
function paintFeather(paint: Paint, random: Random, x: number, y: number, length: number): void {
  const angle = FULL_TURN * (0.06 + random() * 0.38);
  const LEAFLETS = 9;
  for (let index = 1; index <= LEAFLETS; index += 1) {
    const along = (index / LEAFLETS) * length;
    const [stemX, stemY] = [x + Math.cos(angle) * along, y + Math.sin(angle) * along];
    for (const lean of [-1, 1]) {
      const reach = length * 0.15;
      dot(
        paint,
        stemX + Math.cos(angle + lean * 1.3) * reach,
        stemY + Math.sin(angle + lean * 1.3) * reach,
        length * 0.052,
        index % 2 ? "#4f8a4c" : "#6ea85a",
      );
    }
  }
}

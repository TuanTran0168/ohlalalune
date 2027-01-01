import type { Paint } from "@/stage/drawing/brush";
import type { Color } from "@/stage/drawing/color";
import { FULL_TURN } from "@/stage/drawing/numbers";
import type { Random } from "@/stage/drawing/random";

import { dot, drawFalling, paintBow, scaleOf } from "./pieces";
import type { Bulb, SeasonArt } from "./season";

type Silk = readonly [light: string, middle: string, shade: string];

const ROSES: readonly Silk[] = [
  ["#ffd7dc", "#ee8fa4", "#b04a6c"],
  ["#fff1e2", "#f4cdb4", "#c48d78"],
  ["#e7c6ec", "#b781c9", "#744a8e"],
  ["#ffc2a4", "#ea7c62", "#a33f3c"],
];
const LEAF = "#4f7a52";
const DARK_LEAF = "#33573c";
const PETAL: Color = [246, 190, 202];
const PEARL: Color = [255, 222, 190];
/** From the floor to where the flowers come out of the paper. */
const WRAP_SHARE = 0.5;
const ROSES_IN_A_BUNCH = 24;
const SWAG_WIDTH = 230;

const pickSilk = (index: number): Silk => ROSES[index % ROSES.length] ?? ["#fff", "#eee", "#ccc"];

export const womensDay: SeasonArt = {
  /** A bunch of roses in paper, as tall as the person who gets it. */
  paintProp(paint, { ground, height, x }, random) {
    const mouth = ground - height * WRAP_SHARE;
    const half = height * 0.27;
    for (let index = 0; index < 22; index += 1) {
      const angle = -FULL_TURN / 2 + (index / 21) * (FULL_TURN / 2);
      const reach = height * (0.3 + random() * 0.08);
      paintLeaf(paint, x, mouth - height * 0.06, angle, reach, index % 2 ? LEAF : DARK_LEAF);
    }
    // The ones at the back first, so that they look round together.
    const places = Array.from({ length: ROSES_IN_A_BUNCH }, (_, index) => {
      const turn = index * 2.4;
      const reach = Math.sqrt((index + 0.5) / ROSES_IN_A_BUNCH);
      return {
        flowerX: x + Math.cos(turn) * reach * half,
        flowerY: mouth - height * 0.14 + Math.sin(turn) * reach * height * 0.2,
        index,
      };
    }).sort((one, other) => one.flowerY - other.flowerY);
    for (const { flowerX, flowerY, index } of places)
      paintRose(paint, flowerX, flowerY, height * (0.056 + random() * 0.014), pickSilk(index));
    paintGypsophila(paint, random, x, mouth - height * 0.14, half * 1.1, height);
    paintPaper(paint, x, ground, height * WRAP_SHARE, half * 1.12);
    paintBow(paint, x, ground - height * 0.2, height * 0.085, "#e58ba0", "#a84a68");
    return [];
  },

  /** Silk from one side to the other, with roses where it is tied up. */
  paintGarland(paint, layout, random) {
    const { width } = layout;
    const scale = scaleOf(layout);
    const count = Math.max(2, Math.round(width / (SWAG_WIDTH * scale)));
    const swag = width / count;
    const bulbs: Bulb[] = [];
    for (let index = 0; index < count; index += 1) paintSwag(paint, index * swag, swag, swag * 0.17, 15 * scale);
    for (let index = 0; index <= count; index += 1) {
      const x = index * swag;
      for (const [shift, drop, size] of [
        [-15, 9, 8],
        [14, 10, 8.5],
        [0, 17, 10],
      ] as const) {
        paintLeaf(paint, x + shift * scale, drop * scale, random() * FULL_TURN, 17 * scale, LEAF);
        paintRose(paint, x + shift * scale, drop * scale, size * scale, pickSilk(index + shift + 15));
      }
      bulbs.push({ x, y: 32 * scale, radius: 2.6 * scale, color: PEARL });
    }
    return bulbs;
  },

  drawAir: (frame) => drawFalling(frame, PETAL, { size: 3.4, flatness: 0.6, speed: 0.02 }),
};

/** Seen from above: petals that lie over each other and close around a dark heart. */
function paintRose(paint: Paint, x: number, y: number, size: number, [light, middle, shade]: Silk): void {
  dot(paint, x, y, size, shade);
  for (const [ring, count, color] of [
    [0.55, 5, middle],
    [0.34, 4, light],
    [0.16, 3, middle],
  ] as const) {
    for (let petal = 0; petal < count; petal += 1) {
      const angle = (petal / count) * FULL_TURN + ring * 5;
      const [petalX, petalY] = [x + Math.cos(angle) * size * ring, y + Math.sin(angle) * size * ring];
      const reach = size * (0.24 + ring * 0.45);
      paint.fillStyle = color;
      paint.strokeStyle = `${shade}88`;
      paint.lineWidth = Math.max(0.5, size * 0.05);
      paint.beginPath();
      paint.ellipse(petalX, petalY, reach, reach * 0.72, angle + FULL_TURN / 4, 0, FULL_TURN);
      paint.fill();
      paint.stroke();
    }
  }
  dot(paint, x, y, size * 0.1, shade);
}

function paintLeaf(paint: Paint, x: number, y: number, angle: number, length: number, color: string): void {
  const [endX, endY] = [x + Math.cos(angle) * length, y + Math.sin(angle) * length];
  const [sideX, sideY] = [-Math.sin(angle) * length * 0.22, Math.cos(angle) * length * 0.22];
  const [midX, midY] = [(x + endX) / 2, (y + endY) / 2];
  paint.fillStyle = color;
  paint.beginPath();
  paint.moveTo(x, y);
  paint.quadraticCurveTo(midX + sideX, midY + sideY, endX, endY);
  paint.quadraticCurveTo(midX - sideX, midY - sideY, x, y);
  paint.fill();
}

function paintGypsophila(paint: Paint, random: Random, x: number, y: number, half: number, height: number): void {
  for (let index = 0; index < 60; index += 1) {
    const turn = random() * FULL_TURN;
    const reach = 0.75 + random() * 0.45;
    dot(paint, x + Math.cos(turn) * half * reach, y + Math.sin(turn) * height * 0.2 * reach, height * 0.006, "#fff8ef");
  }
}

function paintPaper(paint: Paint, x: number, ground: number, height: number, half: number): void {
  const paper = paint.createLinearGradient(x - half, 0, x + half, 0);
  paper.addColorStop(0, "#c9a58c");
  paper.addColorStop(0.45, "#f8e7d6");
  paper.addColorStop(1, "#b88f79");
  paint.fillStyle = paper;
  paint.beginPath();
  paint.moveTo(x - half, ground - height * 1.06);
  paint.quadraticCurveTo(x - half * 0.4, ground - height * 0.78, x, ground - height * 0.86);
  paint.quadraticCurveTo(x + half * 0.4, ground - height * 0.78, x + half, ground - height * 1.06);
  paint.lineTo(x + half * 0.18, ground - height * 0.36);
  paint.lineTo(x + half * 0.42, ground);
  paint.lineTo(x - half * 0.42, ground);
  paint.lineTo(x - half * 0.18, ground - height * 0.36);
  paint.closePath();
  paint.fill();
  paint.strokeStyle = "#8f6a5855";
  paint.lineWidth = Math.max(1, height * 0.01);
  paint.beginPath();
  for (const lean of [-0.6, -0.15, 0.35, 0.7]) {
    paint.moveTo(x + half * lean, ground - height * 0.88);
    paint.lineTo(x + half * lean * 0.2, ground - height * 0.38);
  }
  paint.stroke();
}

function paintSwag(paint: Paint, left: number, swag: number, sag: number, thickness: number): void {
  const silk = paint.createLinearGradient(0, 0, 0, sag + thickness);
  silk.addColorStop(0, "#9c4f72");
  silk.addColorStop(0.6, "#e7a3b4");
  silk.addColorStop(1, "#b56484");
  paint.fillStyle = silk;
  paint.beginPath();
  paint.moveTo(left, 0);
  paint.quadraticCurveTo(left + swag / 2, sag * 1.5, left + swag, 0);
  paint.lineTo(left + swag, thickness * 0.5);
  paint.quadraticCurveTo(left + swag / 2, sag * 1.5 + thickness * 2.2, left, thickness * 0.5);
  paint.closePath();
  paint.fill();
  paint.strokeStyle = "#7d3a5a66";
  paint.lineWidth = Math.max(1, thickness * 0.08);
  for (const fold of [0.5, 1.1, 1.7]) {
    paint.beginPath();
    paint.moveTo(left, thickness * fold * 0.2);
    paint.quadraticCurveTo(left + swag / 2, sag * 1.5 + thickness * fold, left + swag, thickness * fold * 0.2);
    paint.stroke();
  }
}

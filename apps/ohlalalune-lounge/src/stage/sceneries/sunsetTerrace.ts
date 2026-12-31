import { type Color, css } from "@/stage/drawing/color";
import type { Frame } from "@/stage/room/frame";

import { dot, paintFlowerBank, paintMountainPine, paintPergola, paintSlope, paintStreaks } from "./openAir";
import { doorHeight, drawBorder, drawScreenLight, drawStringLights, fillRectangle, fillSky, halo, paintDoor } from "./pieces";
import type { Canvas, Scenery } from "./scenery";

const SKY = ["#2c2350", "#6d3a6e", "#c85a5c", "#f39a58", "#ffd089"] as const;
const SUN: Color = [255, 214, 140];
const CLOUDS: readonly Color[] = [
  [255, 158, 110],
  [240, 110, 110],
  [150, 84, 130],
];
const LEAVES: readonly Color[] = [
  [38, 54, 40],
  [52, 72, 48],
  [30, 42, 36],
];
const ROSES: readonly Color[] = [
  [255, 246, 236],
  [250, 226, 214],
];
const NEEDLES: readonly [Color, Color] = [
  [28, 30, 38],
  [70, 52, 52],
];
const WINDOW_LIGHTS: readonly Color[] = [
  [255, 206, 128],
  [255, 176, 98],
  [255, 236, 196],
];
const LAMP: Color = [255, 200, 124];
const SUN_X = 0.7;

/** A wooden deck on a hill at sunset, above a valley full of house lights. */
export const sunsetTerrace: Scenery = {
  houseLight: [255, 190, 120],
  floor: { back: [58, 36, 32], front: [104, 66, 46], lip: [70, 44, 34] },
  ground: "#1a1016",
  backdropGlow: 0.55,
  daylight: 0.35,
  lineUp: "acoustic",
  paintBackdrop: paintValley,
  paintForeground({ layout: { height, width }, paint, random }) {
    paintPergola(paint, random, width, height * 0.085, ["#7a5238", "#3a241a"], LEAVES);
  },
  drawProps(frame) {
    drawStringLights(frame, frame.layout.stageY * 0.07, 26, LAMP, 2);
    drawPostLamps(frame);
  },
  drawScreenFrame(frame, screen) {
    // A sheet in a frame of rough beams.
    const { paint } = frame.brush;
    drawScreenLight(frame, screen, [255, 206, 160]);
    fillRectangle(paint, screen.x - 26, screen.y - 22, 12, frame.layout.stageY - screen.y + 22, ["#7a5238", "#3a241a"]);
    fillRectangle(paint, screen.x + screen.width + 14, screen.y - 22, 12, frame.layout.stageY - screen.y + 22, [
      "#7a5238",
      "#3a241a",
    ]);
    paint.fillStyle = "#8a5e40";
    paint.fillRect(screen.x - 40, screen.y - 20, screen.width + 80, 10);
    drawBorder(paint, screen, 8, "#f3e4d0");
  },
  entrance: {
    ground: 0.74,
    sign: { color: "#ffd9a0", glow: "#ff8a4a", light: "#fff4df" },
    paint(canvas) {
      const {
        layout: { centerX, height, width },
        paint,
        random,
      } = canvas;
      const ground = height * 0.74;
      fillSky(paint, width, ground, SKY);
      halo(paint, width * SUN_X, ground * 0.9, height * 0.5, SUN, 0.7);
      paintStreaks(paint, random, width, ground * 0.2, ground * 0.8, 16, CLOUDS);
      paintSlope(paint, random, width, ground, height * 0.2, "#4a2f4c");
      paintSlope(paint, random, width, ground, height * 0.1, "#2c1f33");
      const door = doorHeight(width, height);
      paintDoor(paint, centerX, ground, door, { frame: "#3a241a", leaf: "#6b452f", light: ["#ffe2ac", "#e58c4c"] });
      const bank = { base: ground + 4, height: door * 0.24 };
      paintFlowerBank(paint, random, { ...bank, from: 0, to: centerX - door * 0.42 }, LEAVES, ROSES);
      paintFlowerBank(paint, random, { ...bank, from: centerX + door * 0.42, to: width }, LEAVES, ROSES);
      paintMountainPine(paint, random, centerX - door * 0.95, ground, door * 1.7, -1, NEEDLES);
    },
  },
};

function paintValley({ layout: { centerX, halfStage, height, stageY, width }, paint, random }: Canvas): void {
  const horizon = stageY * 0.62;
  fillSky(paint, width, horizon + 4, SKY);
  halo(paint, width * SUN_X, horizon, stageY * 0.8, SUN, 0.75);
  paintStreaks(paint, random, width, stageY * 0.12, horizon * 0.95, 26, CLOUDS);
  dot(paint, width * SUN_X, horizon - stageY * 0.045, stageY * 0.055, "#fff0c4");

  const base = stageY + 4;
  for (const [rise, color] of [
    [0.52, "#8a4a62"],
    [0.44, "#643a58"],
    [0.37, "#45294a"],
  ] as const) {
    paintSlope(paint, random, width, base, stageY * rise, color);
  }
  const valley = paint.createLinearGradient(0, stageY * 0.66, 0, base);
  valley.addColorStop(0, "#3a2342");
  valley.addColorStop(1, "#1c1226");
  paintSlope(paint, random, width, base, stageY * 0.3, valley);
  // Houses far below: more of them, and smaller, towards the mountains.
  const houses = Math.round(width * 0.42);
  for (let house = 0; house < houses; house += 1) {
    const near = random() ** 1.6;
    const color = WINDOW_LIGHTS[Math.floor(random() * WINDOW_LIGHTS.length)];
    if (!color) return;
    const [x, y] = [random() * width, stageY * (0.77 + near * 0.18)];
    const size = 0.7 + near * 1.3;
    if (random() < 0.12) halo(paint, x, y, size * 7, color, 0.5);
    dot(paint, x, y, size, css(color, 0.5 + random() * 0.5));
  }

  // The railing of the deck, and white roses along it.
  paint.fillStyle = "#3b2620";
  const rail = stageY * 0.8;
  for (let post = 0; post <= 14; post += 1) paint.fillRect((post / 14) * width - 3, rail, 6, base - rail);
  paint.fillRect(0, rail, width, 7);
  paint.fillRect(0, rail + stageY * 0.07, width, 3);
  paintFlowerBank(paint, random, { from: -10, to: width + 10, base, height: stageY * 0.13 }, LEAVES, ROSES);
  const tall = Math.min(stageY * 1.02, height);
  const side = Math.max(width * 0.05, centerX - halfStage * 1.12);
  paintMountainPine(paint, random, side, base, tall, 1, NEEDLES);
}

/** Storm lanterns on the posts of the deck. */
function drawPostLamps({ brush, drift, layout: { centerX, halfStage, stageY }, mood }: Frame): void {
  const { paint } = brush;
  const level = 0.4 + mood.house * 0.4 + mood.stage * 0.3;
  for (const side of [-1, 1]) {
    const [x, y] = [centerX + side * halfStage * 0.98, stageY * 0.74];
    fillRectangle(paint, x - 4, y, 8, stageY * 0.24, ["#6b452f", "#35211a"]);
    paint.fillStyle = "#241612";
    paint.fillRect(x - 8, y - 20, 16, 20);
    paint.fillStyle = css(LAMP, level);
    paint.fillRect(x - 5, y - 17, 10, 14);
    const flicker = 1 + Math.sin(drift * 5 + side) * 0.05;
    brush.addLight(() => brush.glow(x, y - 10, 58 * flicker, 58 * flicker, LAMP, 0.55 * level));
  }
}

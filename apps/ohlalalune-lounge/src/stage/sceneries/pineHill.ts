import { css } from "@/stage/drawing/color";

import {
  doorHeight,
  drawBorder,
  drawScreenLight,
  drawStringLights,
  fillRectangle,
  fillSky,
  halo,
  paintMoon,
  paintPine,
  paintRidge,
  paintStars,
} from "./pieces";
import type { Canvas, Scenery } from "./scenery";

const SKY = ["#071318", "#12303a", "#3a5560"] as const;

/** An open-air stage among pines, with fog lying between the trunks. */
const CABIN_DOOR = { width: 0.32, height: 0.5 };

export const pineHill: Scenery = {
  houseLight: [255, 200, 130],
  floor: { back: [24, 24, 20], front: [58, 46, 32], lip: [44, 34, 24] },
  ground: "#0a1412",
  backdropGlow: 0.42,
  lineUp: "modern",
  paintBackdrop: paintForest,
  drawProps(frame) {
    drawStringLights(frame, frame.layout.stageY * 0.05, 34, [255, 196, 116], 3);
  },
  drawScreenFrame(frame, screen) {
    // A white cloth tied between two trunks.
    const { paint } = frame.brush;
    drawScreenLight(frame, screen, [255, 236, 206]);
    const trunk = 16;
    for (const x of [screen.x - 30 - trunk, screen.x + screen.width + 30]) {
      paint.fillStyle = "#1c1511";
      paint.fillRect(x, 0, trunk, frame.layout.stageY);
      paint.fillStyle = "#3a2b2088";
      paint.fillRect(x + 3, 0, 4, frame.layout.stageY);
    }
    drawBorder(paint, screen, 9, css([238, 232, 216], 0.4 + frame.mood.stage * 0.5));
    paint.strokeStyle = "#b9a988";
    paint.lineWidth = 2;
    paint.beginPath();
    for (const [side, x] of [
      [-1, screen.x - 9],
      [1, screen.x + screen.width + 9],
    ] as const) {
      for (const y of [screen.y - 7, screen.y + screen.height + 7]) {
        paint.moveTo(x, y);
        paint.lineTo(x + side * 26, y - 8);
      }
    }
    paint.stroke();
  },
  entrance: {
    ground: 0.72,
    sign: { color: "#ffd79a", glow: "#ff9d3c", light: "#fff6e2" },
    door: CABIN_DOOR,
    paint(canvas) {
      const {
        layout: { centerX, height, width },
        paint,
        random,
        scene,
      } = canvas;
      const ground = height * 0.72;
      fillSky(paint, width, ground, SKY);
      paintStars(paint, random, width, ground * 0.5, 90);
      paintMoon(paint, scene.moon, width * 0.22, ground * 0.7, Math.min(width, height) * 0.04, "#173640");
      paintRidge(paint, random, width, ground, height * 0.2, "#17323a");
      paintTrees(canvas, ground, height * 0.5, "#0c2025");
      const size = doorHeight(width, height);
      paintCabin(paint, centerX, ground, size);
      paintTrees(canvas, ground + 8, height * 0.75, "#061013", 0.3);
    },
  },
};

function paintForest(canvas: Canvas): void {
  const {
    layout: { height, stageY, width },
    paint,
    random,
    scene,
  } = canvas;
  fillSky(paint, width, stageY + 4, SKY);
  paintStars(paint, random, width, stageY * 0.5, 110);
  paintMoon(paint, scene.moon, width * 0.85, stageY * 0.8, Math.min(width, height) * 0.04, "#173640");
  paintRidge(paint, random, width, stageY + 4, stageY * 0.42, "#1b3b44");
  for (const [tall, color] of [
    [0.62, "#15323a"],
    [0.8, "#0e2329"],
    [1.02, "#081519"],
  ] as const) {
    paintTrees(canvas, stageY + 4, stageY * tall, color);
    fillSky(paint, width, stageY + 4, ["#8fa9ad00", "#8fa9ad00", "#8fa9ad2e"]);
  }
}

/** `clearing` keeps a share of the width in the middle free of trees. */
function paintTrees(
  { layout: { centerX, width }, paint, random }: Canvas,
  base: number,
  tall: number,
  color: string,
  clearing = 0,
): void {
  const count = Math.ceil(width / (tall * 0.17));
  for (let index = 0; index <= count; index += 1) {
    const x = ((index + (random() - 0.5) * 0.8) / count) * width;
    const height = tall * (0.65 + random() * 0.35);
    if (Math.abs(x - centerX) > width * clearing) paintPine(paint, x, base, height, color);
  }
}

function paintCabin(paint: Canvas["paint"], x: number, ground: number, size: number): void {
  halo(paint, x, ground - size * 0.5, size * 1.8, [255, 176, 96], 0.5);
  fillRectangle(paint, x - size * 0.7, ground - size * 0.7, size * 1.4, size * 0.7, ["#4a3222", "#2c1d15"]);
  paint.fillStyle = "#1c120d";
  for (let plank = 1; plank < 8; plank += 1)
    paint.fillRect(x - size * 0.7, ground - size * 0.7 + plank * size * 0.0875, size * 1.4, 1.5);
  paint.beginPath();
  paint.moveTo(x - size * 0.9, ground - size * 0.66);
  paint.lineTo(x, ground - size * 1.2);
  paint.lineTo(x + size * 0.9, ground - size * 0.66);
  paint.fill();
  fillRectangle(
    paint,
    x - (size * CABIN_DOOR.width) / 2,
    ground - size * CABIN_DOOR.height,
    size * CABIN_DOOR.width,
    size * CABIN_DOOR.height,
    ["#ffd796", "#e08a42"],
  );
  for (const side of [-1, 1])
    fillRectangle(paint, x + side * size * 0.44 - size * 0.12, ground - size * 0.5, size * 0.24, size * 0.2, [
      "#ffd796",
      "#e08a42",
    ]);
}

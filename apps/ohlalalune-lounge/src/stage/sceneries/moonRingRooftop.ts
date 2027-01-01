import type { Paint } from "@/stage/drawing/brush";
import { type Color, css, mix, WHITE } from "@/stage/drawing/color";
import { FULL_TURN } from "@/stage/drawing/numbers";
import type { Random } from "@/stage/drawing/random";
import type { Frame } from "@/stage/room/frame";

import { dot, paintTree } from "./openAir";
import {
  doorHeight,
  drawBorder,
  drawScreenLight,
  drawStringLights,
  fillRectangle,
  fillSky,
  halo,
  paintDoor,
  paintStars,
} from "./pieces";
import type { Canvas, Scenery } from "./scenery";

const SKY = ["#070b1e", "#141d44", "#34356a", "#6a4a78"] as const;
const LEAVES: readonly Color[] = [
  [18, 34, 36],
  [28, 50, 46],
  [42, 70, 56],
];
const FAIRY_LIGHT: Color = [255, 214, 146];
const WINDOWS: readonly Color[] = [
  [255, 210, 140],
  [170, 206, 255],
  [255, 236, 206],
];
/** The light runs around the ring once in this many seconds. */
const LAP_SECONDS = 16;
const FAIRY_LIGHTS = 34;
const GOLDEN_ANGLE = 2.4;

/** A roof above the city with a ring of light as tall as a house. */
export const moonRingRooftop: Scenery = {
  houseLight: [255, 196, 140],
  floor: { back: [30, 28, 46], front: [62, 52, 68], lip: [46, 38, 54] },
  ground: "#0b0d1c",
  backdropGlow: 0.4,
  lineUp: "modern",
  paintBackdrop: paintSkyline,
  drawProps(frame) {
    drawRing(frame);
    drawFairyLights(frame);
    drawStringLights(frame, frame.layout.stageY * 0.06, 20, FAIRY_LIGHT, 1);
  },
  drawScreenFrame(frame, screen) {
    // It hangs on two cables in the middle of the ring.
    const { paint } = frame.brush;
    drawScreenLight(frame, screen, [255, 226, 180]);
    paint.fillStyle = "#1b1c30";
    for (const share of [0.12, 0.88]) paint.fillRect(screen.x + screen.width * share, 0, 3, screen.y);
    drawBorder(paint, screen, 10, "#23233c");
    drawBorder(paint, screen, 3, css(mix(frame.mood.light, WHITE, 0.4), 0.9));
  },
  entrance: {
    ground: 0.73,
    sign: { color: "#ffe9c4", glow: "#f0a850", light: "#fffaf0" },
    paint({ layout: { centerX, height, width }, paint, random }) {
      const ground = height * 0.73;
      fillSky(paint, width, ground, SKY);
      paintStars(paint, random, width, ground * 0.5, 90);
      paintBlocks(paint, random, width, ground, height * 0.36, "#151733");
      const door = doorHeight(width, height);
      const radius = door * 0.8;
      halo(paint, centerX, ground - radius * 0.76, radius * 2.2, FAIRY_LIGHT, 0.45);
      paint.strokeStyle = "#fff1d2";
      paint.lineWidth = 9;
      paint.beginPath();
      paint.arc(centerX, ground - radius * 0.76, radius, 0, FULL_TURN);
      paint.stroke();
      for (const side of [-1, 1]) paintTree(paint, random, centerX + side * door * 1.15, ground, door * 1.05, LEAVES);
      paintDoor(paint, centerX, ground, door, { frame: "#1b1a30", leaf: "#3a3556", light: ["#ffe6b8", "#d98f5c"] });
    },
  },
};

function paintSkyline({ layout: { centerX, halfStage, stageY, width }, paint, random }: Canvas): void {
  const base = stageY + 4;
  fillSky(paint, width, base, SKY);
  paintStars(paint, random, width, stageY * 0.45, 80);
  halo(paint, width * 0.5, base, width * 0.55, [255, 150, 120], 0.3);
  paintBlocks(paint, random, width, base, stageY * 0.56, "#232650");
  paintBlocks(paint, random, width, base, stageY * 0.36, "#161836");
  // A low wall with planters.
  fillRectangle(paint, 0, stageY * 0.86, width, base - stageY * 0.86, ["#2e2c48", "#1a1a2e"]);
  paint.fillStyle = "#454268";
  paint.fillRect(0, stageY * 0.86, width, 4);
  for (const x of treesAt(centerX, halfStage, width)) paintTree(paint, random, x, stageY * 0.97, stageY * 0.72, LEAVES);
}

const treesAt = (centerX: number, halfStage: number, width: number): number[] => {
  const distance = Math.min(halfStage * 1.02, width * 0.47);
  return [centerX - distance, centerX + distance];
};

function paintBlocks(paint: Paint, random: Random, width: number, base: number, tall: number, color: string): void {
  for (let x = -20; x < width;) {
    const blockWidth = 34 + random() * 62;
    const height = tall * (0.3 + random() * 0.7);
    paint.fillStyle = color;
    paint.fillRect(x, base - height, blockWidth, height);
    if (random() < 0.3) paint.fillRect(x + blockWidth / 2 - 1, base - height - 18, 2, 18);
    for (let y = base - height + 9; y < base - 6; y += 11) {
      for (let column = x + 6; column < x + blockWidth - 6; column += 9) {
        const window = WINDOWS[Math.floor(random() * WINDOWS.length)];
        if (random() > 0.24 || !window) continue;
        paint.fillStyle = css(window, 0.25 + random() * 0.5);
        paint.fillRect(column, y, 4, 5);
      }
    }
    x += blockWidth + random() * 8;
  }
}

function drawRing({ brush, drift, layout: { centerX, halfStage, stageY, usable }, mood, places }: Frame): void {
  const { paint } = brush;
  const radius = Math.min(stageY * 0.43, halfStage * 0.72);
  const y = stageY - radius - usable * 0.03;
  const level = 0.35 + mood.house * 0.3 + mood.stage * 0.5;
  const color = mix(mood.light, WHITE, 0.55);
  brush.addLight(() => {
    brush.glow(centerX, y, radius * 1.9, radius * 1.9, mood.light, 0.34 * level);
    for (const [width, alpha] of [
      [radius * 0.17, 0.1],
      [radius * 0.09, 0.22],
    ] as const) {
      paint.strokeStyle = css(mood.light, alpha * level);
      paint.lineWidth = width;
      paint.beginPath();
      paint.arc(centerX, y, radius, 0, FULL_TURN);
      paint.stroke();
    }
  });
  paint.strokeStyle = css(color, Math.min(1, level));
  paint.lineWidth = radius * 0.035;
  paint.beginPath();
  paint.arc(centerX, y, radius, 0, FULL_TURN);
  paint.stroke();
  if (places.screen && !places.band) return;
  const angle = (drift / LAP_SECONDS) * FULL_TURN;
  brush.addLight(() => {
    for (const half of [0, Math.PI]) {
      brush.glow(
        centerX + Math.cos(angle + half) * radius,
        y + Math.sin(angle + half) * radius,
        radius * 0.3,
        radius * 0.3,
        WHITE,
        0.5 * level,
      );
    }
  });
}

/** Small bulbs wound into the crowns of the trees. */
function drawFairyLights({ brush, drift, layout: { centerX, halfStage, stageY, width }, mood }: Frame): void {
  const level = 0.45 + mood.house * 0.3 + mood.stage * 0.3;
  for (const [tree, x] of treesAt(centerX, halfStage, width).entries()) {
    for (let light = 0; light < FAIRY_LIGHTS; light += 1) {
      // Seeds in a sunflower: evenly spread without a pattern to see.
      const distance = Math.sqrt((light + 0.5) / FAIRY_LIGHTS) * stageY * 0.2;
      const angle = light * GOLDEN_ANGLE + tree;
      const [bulbX, bulbY] = [x + Math.cos(angle) * distance * 1.15, stageY * 0.47 + Math.sin(angle) * distance];
      const shine = level * (0.7 + 0.3 * Math.sin(drift * 1.1 + light * 2.3));
      dot(brush.paint, bulbX, bulbY, 1.5, css([255, 240, 206], shine));
      if (light % 2) brush.addLight(() => brush.glow(bulbX, bulbY, 11, 11, FAIRY_LIGHT, shine * 0.6));
    }
  }
}

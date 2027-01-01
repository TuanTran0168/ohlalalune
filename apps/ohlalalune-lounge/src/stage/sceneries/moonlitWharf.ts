import type { Paint } from "@/stage/drawing/brush";
import { css } from "@/stage/drawing/color";
import type { Frame } from "@/stage/room/frame";

import {
  drawBorder,
  drawScreenLight,
  drawStringLights,
  fillRectangle,
  fillSky,
  paintLantern,
  paintMoon,
  paintRidge,
  paintStars,
} from "./pieces";
import type { Canvas, Scenery } from "./scenery";

const SKY = ["#060c22", "#122247", "#2c4468"] as const;
const LANTERN_SILK = ["#fff0c2", "#f2a65a", "#8a4a2c"] as const;
const HORIZON = 0.72;

/** A stage on the river, under the moon of that very evening. */
export const moonlitWharf: Scenery = {
  houseLight: [255, 206, 148],
  floor: { back: [26, 22, 26], front: [62, 44, 34], lip: [48, 32, 26] },
  ground: "#0a1020",
  backdropGlow: 0.45,
  lineUp: "strings",
  paintBackdrop: paintRiver,
  drawProps(frame) {
    drawRipples(frame);
    drawStringLights(frame, frame.layout.stageY * 0.07, 26, [255, 214, 150]);
  },
  drawScreenFrame(frame, screen) {
    // The sail of a boat: a mast, two yards and ropes around the picture.
    const { paint } = frame.brush;
    drawScreenLight(frame, screen, [214, 226, 255]);
    drawBorder(paint, screen, 10, css([226, 214, 188], 0.45 + frame.mood.stage * 0.5));
    paint.fillStyle = "#4a3021";
    const right = screen.x + screen.width;
    const bottom = screen.y + screen.height;
    paint.fillRect(screen.x - 26, screen.y - 16, screen.width + 52, 8);
    paint.fillRect(screen.x - 26, bottom + 9, screen.width + 52, 8);
    paint.strokeStyle = "#8d7455";
    paint.lineWidth = 1.5;
    paint.beginPath();
    for (const x of [screen.x - 20, right + 20]) {
      paint.moveTo(x, screen.y - 10);
      paint.lineTo(x, bottom + 14);
    }
    paint.stroke();
  },
  entrance: {
    ground: 0.68,
    sign: { color: "#ffe2a8", glow: "#ffb74f", light: "#fffaf0" },
    paint(canvas) {
      const { layout, paint, random, scene } = canvas;
      const { centerX, height, width } = layout;
      const ground = height * 0.68;
      fillSky(paint, width, ground, SKY);
      paintStars(paint, random, width, ground * 0.7, 140);
      paintMoon(paint, scene.moon, width * 0.78, ground * 0.75, Math.min(width, height) * 0.045, "#1a2c50");
      paintRidge(paint, random, width, ground, height * 0.1, "#0b1730");
      // The jetty leads towards the light.
      const reach = height * 0.24;
      paint.fillStyle = "#3a281d";
      paint.beginPath();
      paint.moveTo(centerX - width * 0.05, ground - reach);
      paint.lineTo(centerX + width * 0.05, ground - reach);
      paint.lineTo(centerX + Math.min(width * 0.34, 300), ground);
      paint.lineTo(centerX - Math.min(width * 0.34, 300), ground);
      paint.fill();
      for (let post = 0; post < 4; post += 1) {
        const share = post / 3;
        const spread = width * 0.05 + share * (Math.min(width * 0.34, 300) - width * 0.05);
        const y = ground - reach * (1 - share);
        const size = 6 + share * 12;
        for (const side of [-1, 1]) {
          paint.fillStyle = "#241811";
          paint.fillRect(centerX + side * spread - size * 0.15, y - size * 4, size * 0.3, size * 4);
          paintLantern(paint, centerX + side * spread, y - size * 4, size, LANTERN_SILK);
        }
      }
      paintBoat(paint, centerX, ground - reach, Math.min(width * 0.3, height * 0.24));
    },
  },
};

function paintRiver({ layout: { height, stageY, width }, paint, random, scene }: Canvas): void {
  const horizon = stageY * HORIZON;
  fillSky(paint, width, horizon + 1, SKY);
  paintStars(paint, random, width, horizon * 0.8, 170);
  const moonX = width * 0.16;
  const radius = Math.min(width, height) * 0.045;
  paintMoon(paint, scene.moon, moonX, horizon * 0.9, radius, "#1a2c50");
  paintRidge(paint, random, width, horizon + 1, stageY * 0.16, "#0e1c39");
  paintRidge(paint, random, width, horizon + 1, stageY * 0.08, "#091327");
  fillRectangle(paint, 0, horizon, width, stageY - horizon + 4, ["#24395c", "#0a1224"]);
  paint.fillStyle = "#ffd59a";
  for (let index = 0; index < 26; index += 1) {
    const x = random() * width;
    paint.globalAlpha = 0.3 + random() * 0.6;
    paint.fillRect(x, horizon - 4 - random() * 5, 2, 2);
    paint.globalAlpha *= 0.3;
    paint.fillRect(x, horizon + 2, 2, 8 + random() * 14);
  }
  paint.globalAlpha = 1;
}

function drawRipples({ brush, drift, layout: { stageY, width } }: Frame): void {
  const horizon = stageY * HORIZON;
  const moonX = width * 0.16;
  brush.addLight(() => {
    for (let index = 0; index < 14; index += 1) {
      const share = index / 13;
      const sway = Math.sin(drift * 1.1 + index * 1.3) * (3 + share * 9);
      brush.glow(
        moonX + sway,
        horizon + share * (stageY - horizon),
        14 + share * 34,
        2.5,
        [220, 226, 240],
        0.4 * (1 - share * 0.6),
      );
    }
  });
}

function paintBoat(paint: Paint, x: number, waterline: number, size: number): void {
  paint.fillStyle = "#1c120e";
  paint.beginPath();
  paint.moveTo(x - size, waterline - size * 0.16);
  paint.quadraticCurveTo(x, waterline + size * 0.14, x + size, waterline - size * 0.16);
  paint.lineTo(x + size * 0.7, waterline + size * 0.08);
  paint.lineTo(x - size * 0.7, waterline + size * 0.08);
  paint.fill();
  fillRectangle(paint, x - size * 0.42, waterline - size * 0.36, size * 0.84, size * 0.36, ["#ffd59a", "#d07a3c"]);
  paint.fillStyle = "#33211a";
  paint.beginPath();
  paint.moveTo(x - size * 0.56, waterline - size * 0.34);
  paint.quadraticCurveTo(x, waterline - size * 0.74, x + size * 0.56, waterline - size * 0.34);
  paint.fill();
  for (const post of [-0.42, -0.14, 0.12, 0.4])
    paint.fillRect(x + size * post, waterline - size * 0.36, size * 0.03, size * 0.36);
}

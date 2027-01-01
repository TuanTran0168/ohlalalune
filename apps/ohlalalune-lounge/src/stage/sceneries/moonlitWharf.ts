import { css } from "@/stage/drawing/color";
import type { Frame } from "@/stage/room/frame";

import {
  drawBorder,
  drawScreenLight,
  drawStringLights,
  fillRectangle,
  fillSky,
  paintMoon,
  paintRidge,
  paintStars,
} from "./pieces";
import { moonlitWharfEntrance } from "./entrances/moonlitWharf";
import type { Canvas, Scenery } from "./scenery";

const SKY = ["#060c22", "#122247", "#2c4468"] as const;
const HORIZON = 0.72;

/** A stage on the river, under the moon of that very evening. */
export const moonlitWharf: Scenery = {
  houseLight: [255, 206, 148],
  air: [60, 110, 190],
  floor: { back: [26, 22, 26], front: [62, 44, 34], lip: [48, 32, 26] },
  ground: "#0a1020",
  backdropGlow: 0.45,
  lineUp: "strings",
  seating: { chair: "rattan", color: [150, 112, 70], hasTables: true },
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
  entrance: moonlitWharfEntrance,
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

import { css } from "@/stage/drawing/color";

import { drawBorder, drawScreenLight, drawStringLights, fillSky, paintMoon, paintRidge, paintStars } from "./pieces";
import { paintPines } from "./openAir";
import { pineHillEntrance } from "./entrances/pineHill";
import type { Canvas, Scenery } from "./scenery";

const SKY = ["#071318", "#12303a", "#3a5560"] as const;

/** An open-air stage among pines, with fog lying between the trunks. */
export const pineHill: Scenery = {
  houseLight: [255, 200, 130],
  air: [70, 120, 150],
  floor: { back: [24, 24, 20], front: [58, 46, 32], lip: [44, 34, 24] },
  ground: "#0a1412",
  backdropGlow: 0.42,
  lineUp: "hillside",
  seating: { chair: "bench", color: [150, 104, 68], hasTables: false },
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
  entrance: pineHillEntrance,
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
    paintPines(canvas, stageY + 4, stageY * tall, color);
    fillSky(paint, width, stageY + 4, ["#8fa9ad00", "#8fa9ad00", "#8fa9ad2e"]);
  }
}

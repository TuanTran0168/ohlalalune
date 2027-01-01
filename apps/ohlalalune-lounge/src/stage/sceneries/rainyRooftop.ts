import type { Paint } from "@/stage/drawing/brush";
import { css, parseColor } from "@/stage/drawing/color";
import type { Random } from "@/stage/drawing/random";

import { doorHeight, drawBorder, drawScreenLight, drawStringLights, fillRectangle, fillSky, halo, paintDoor } from "./pieces";
import type { Canvas, Scenery } from "./scenery";

const SKY = ["#0a0c1c", "#1d1c3a", "#4a2f52"] as const;
const WINDOW_COLORS = ["#ffd08a", "#ffb870", "#a9d4ff", "#ff9ec7"] as const;

/** Under an awning, high above a blurred city, in the rain. */
export const rainyRooftop: Scenery = {
  houseLight: [255, 184, 150],
  floor: { back: [24, 22, 34], front: [48, 42, 58], lip: [40, 34, 48] },
  ground: "#0d0c18",
  backdropGlow: 0.4,
  lineUp: "modern",
  paintBackdrop: paintCity,
  paintForeground: paintAwning,
  drawProps(frame) {
    drawStringLights(frame, frame.layout.stageY * 0.12, 18, [255, 178, 140], 1);
  },
  drawScreenFrame(frame, screen) {
    // An old billboard with a neon outline.
    const { brush, mood, scene } = frame;
    const { paint } = brush;
    const neon = parseColor(scene.accentColor);
    paint.fillStyle = "#15131f";
    for (const share of [0.12, 0.5, 0.88])
      paint.fillRect(
        screen.x + screen.width * share - 4,
        screen.y + screen.height,
        8,
        frame.layout.stageY - screen.y - screen.height,
      );
    drawScreenLight(frame, screen, neon);
    drawBorder(paint, screen, 14, "#1d1a2b");
    paint.save();
    paint.strokeStyle = css(neon, 0.6 + 0.4 * mood.stage);
    paint.lineWidth = 3;
    paint.strokeRect(screen.x - 7, screen.y - 7, screen.width + 14, screen.height + 14);
    paint.restore();
  },
  entrance: {
    ground: 0.72,
    sign: { color: "#ff8fc0", glow: "#ff3f94", light: "#fff0f7" },
    paint({ layout: { centerX, height, width }, paint, random }) {
      const ground = height * 0.72;
      fillSky(paint, width, ground, SKY);
      paintTowers(paint, random, width, ground, height * 0.42, "#15142a");
      // The stair head that opens on the roof.
      const door = doorHeight(width, height);
      fillRectangle(paint, centerX - door * 0.75, ground - door * 1.3, door * 1.5, door * 1.3, ["#2a2740", "#1a182b"]);
      paintDoor(paint, centerX, ground, door, { frame: "#100e1c", leaf: "#3a3558", light: ["#ffdcb0", "#d9788a"] });
      paint.fillStyle = "#12101e";
      paint.fillRect(centerX - door * 0.95, ground - door * 1.36, door * 1.9, door * 0.07);
      paint.fillRect(0, ground - 16, width, 16);
    },
  },
};

function paintCity({ layout: { stageY, width }, paint, random }: Canvas): void {
  fillSky(paint, width, stageY + 4, SKY);
  halo(paint, width * 0.5, stageY, width * 0.6, [255, 120, 150], 0.25);
  paintTowers(paint, random, width, stageY + 4, stageY * 0.62, "#1c1a35");
  paintTowers(paint, random, width, stageY + 4, stageY * 0.4, "#121126");
  // Street lights out of focus.
  for (let index = 0; index < 46; index += 1) {
    const color = parseColor(WINDOW_COLORS[Math.floor(random() * WINDOW_COLORS.length)] ?? WINDOW_COLORS[0]);
    paint.fillStyle = css(color, 0.06 + random() * 0.14);
    paint.beginPath();
    paint.arc(random() * width, stageY * (0.55 + random() * 0.42), 6 + random() * 20, 0, Math.PI * 2);
    paint.fill();
  }
}

function paintTowers(paint: Paint, random: Random, width: number, base: number, tall: number, color: string): void {
  for (let x = -20; x < width;) {
    const towerWidth = 40 + random() * 70;
    const height = tall * (0.35 + random() * 0.65);
    paint.fillStyle = color;
    paint.fillRect(x, base - height, towerWidth, height);
    for (let y = base - height + 10; y < base - 8; y += 13) {
      for (let column = x + 7; column < x + towerWidth - 8; column += 11) {
        if (random() > 0.2) continue;
        paint.fillStyle = WINDOW_COLORS[Math.floor(random() * WINDOW_COLORS.length)] ?? WINDOW_COLORS[0];
        paint.globalAlpha = 0.25 + random() * 0.45;
        paint.fillRect(column, y, 5, 6);
      }
    }
    paint.globalAlpha = 1;
    x += towerWidth + random() * 12;
  }
}

function paintAwning({ layout: { height, width }, paint }: Canvas): void {
  const drop = Math.max(20, height * 0.045);
  fillRectangle(paint, 0, 0, width, drop, ["#0c0b16", "#26233a"]);
  paint.fillStyle = "#38344f";
  paint.fillRect(0, drop, width, 4);
}

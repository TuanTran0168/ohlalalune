import type { Paint } from "@/stage/drawing/brush";
import { css, parseColor } from "@/stage/drawing/color";
import type { Random } from "@/stage/drawing/random";

import { doorHeight, drawBorder, drawScreenLight, fillRectangle, fillSky, halo, paintDoor } from "./pieces";
import type { Scenery } from "./scenery";

/** A brick cellar with an arched ceiling, thin smoke and blue light. */
export const jazzCellar: Scenery = {
  houseLight: [255, 176, 110],
  floor: { back: [18, 16, 26], front: [40, 32, 40], lip: [32, 24, 32] },
  ground: "#0c0a12",
  backdropGlow: 0.14,
  lineUp: "brass",
  paintBackdrop({ layout: { centerX, halfStage, stageY, width }, paint, random }) {
    paintBricks(paint, random, width, stageY + 4);
    for (const side of [-1, 0, 1])
      paintArch(paint, centerX + side * halfStage * 0.95, stageY + 4, halfStage * 0.42, stageY * 0.78);
    fillSky(paint, width, stageY + 4, ["#08070fcc", "#08070f22", "#08070f88"]);
  },
  drawProps({ brush, layout: { halfStage, centerX, stageY }, mood, scene }) {
    // A neon note on the wall.
    const neon = parseColor(scene.accentColor);
    const { paint } = brush;
    const x = centerX - halfStage * 0.95;
    const y = stageY * 0.45;
    const size = stageY * 0.1;
    paint.strokeStyle = css(neon, 0.35 + mood.house * 0.3 + mood.stage * 0.35);
    paint.lineWidth = 4;
    paint.lineCap = "round";
    paint.beginPath();
    paint.ellipse(x - size * 0.3, y + size * 0.7, size * 0.26, size * 0.18, -0.3, 0, Math.PI * 2);
    paint.moveTo(x - size * 0.05, y + size * 0.65);
    paint.lineTo(x - size * 0.05, y - size * 0.7);
    paint.quadraticCurveTo(x + size * 0.2, y - size * 0.3, x + size * 0.5, y - size * 0.1);
    paint.stroke();
    brush.addLight(() => brush.glow(x, y, size * 3, size * 3, neon, 0.3));
  },
  drawScreenFrame(frame, screen) {
    // An old television: a wooden case with two knobs and an aerial.
    const { paint } = frame.brush;
    drawScreenLight(frame, screen, [150, 190, 255]);
    const middle = screen.x + screen.width / 2;
    paint.strokeStyle = "#9a93a6";
    paint.lineWidth = 2.5;
    paint.beginPath();
    paint.moveTo(middle - 40, screen.y - 44);
    paint.lineTo(middle, screen.y - 14);
    paint.lineTo(middle + 46, screen.y - 50);
    paint.stroke();
    const wood = paint.createLinearGradient(0, screen.y, 0, screen.y + screen.height);
    wood.addColorStop(0, "#6b432a");
    wood.addColorStop(1, "#3c2417");
    drawBorder(paint, screen, 16, wood);
    drawBorder(paint, screen, 5, "#17131c");
    for (const offset of [-22, 22]) frame.brush.dot(middle + offset, screen.y + screen.height + 10.5, 3.6, "#d9b27c");
  },
  entrance: {
    ground: 0.74,
    sign: { color: "#8fbcff", glow: "#3f78ff", light: "#f0f6ff" },
    paint({ layout: { centerX, height, width }, paint, random }) {
      const ground = height * 0.74;
      paintBricks(paint, random, width, ground);
      fillSky(paint, width, ground, ["#06060ce0", "#06060c66"]);
      const door = doorHeight(width, height);
      paintDoor(paint, centerX, ground, door, { frame: "#0c0a12", leaf: "#2c2438", light: ["#ffd9a0", "#c9704a"] });
      // Steps that lead down.
      for (let step = 0; step < 3; step += 1) {
        paint.fillStyle = ["#2a2632", "#221e2a", "#1a1722"][step] ?? "#1a1722";
        paint.fillRect(centerX - door * (0.5 + step * 0.12), ground - 24 + step * 8, door * (1 + step * 0.24), 8);
      }
      for (const side of [-1, 1]) {
        halo(paint, centerX + side * door * 0.62, ground - door * 0.8, door * 0.5, [140, 180, 255], 0.55);
        fillRectangle(paint, centerX + side * door * 0.62 - 6, ground - door * 0.88, 12, 22, ["#f0f6ff", "#8fbcff"]);
      }
    },
  },
};

function paintBricks(paint: Paint, random: Random, width: number, height: number): void {
  paint.fillStyle = "#1a1016";
  paint.fillRect(0, 0, width, height);
  const brickWidth = 34;
  const brickHeight = 13;
  for (let row = 0; row * brickHeight < height; row += 1) {
    for (let x = (row % 2) * -brickWidth * 0.5; x < width; x += brickWidth) {
      const shade = random();
      paint.fillStyle = css([92 + shade * 46, 44 + shade * 22, 40 + shade * 20]);
      paint.fillRect(x + 1, row * brickHeight + 1, brickWidth - 2, brickHeight - 2);
    }
  }
}

function paintArch(paint: Paint, x: number, base: number, half: number, height: number): void {
  paint.beginPath();
  paint.moveTo(x - half, base);
  paint.lineTo(x - half, base - height + half);
  paint.arc(x, base - height + half, half, Math.PI, 0);
  paint.lineTo(x + half, base);
  paint.closePath();
  paint.fillStyle = "#0d0a14b8";
  paint.fill();
  paint.strokeStyle = "#7a4238";
  paint.lineWidth = 9;
  paint.setLineDash([12, 2]);
  paint.stroke();
  paint.setLineDash([]);
}

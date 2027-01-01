import type { Paint } from "@/stage/drawing/brush";
import { css, parseColor } from "@/stage/drawing/color";

import { drawBorder, drawScreenLight, fillSky } from "./pieces";
import { paintBricks } from "./materials";
import { jazzCellarEntrance } from "./entrances/jazzCellar";
import type { Scenery } from "./scenery";

/** A brick cellar with an arched ceiling, thin smoke and blue light. */
export const jazzCellar: Scenery = {
  houseLight: [255, 176, 110],
  air: [92, 84, 200],
  floor: { back: [18, 16, 26], front: [40, 32, 40], lip: [32, 24, 32] },
  ground: "#0c0a12",
  backdropGlow: 0.14,
  lineUp: "brass",
  seating: { chair: "bentwood", color: [128, 78, 56], hasTables: true },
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
  entrance: jazzCellarEntrance,
};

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

import type { Paint } from "@/stage/drawing/brush";
import { type Color, css, mix } from "@/stage/drawing/color";
import { FULL_TURN } from "@/stage/drawing/numbers";
import type { Frame } from "@/stage/room/frame";

import { doorHeight, drawBorder, drawScreenLight, fillRectangle, fillSky, halo, paintDoor } from "./pieces";
import type { Canvas, Scenery } from "./scenery";

const GOLD: Color = [232, 176, 88];
const CANDLE_LIGHT: Color = [255, 206, 132];
const RAYS = 26;
const FOLDS = 7;
const ARCHES = [1, 0.86, 0.72] as const;

/** An old theatre: rays of gold, arches, chandeliers and red velvet at the sides. */
export const goldenHall: Scenery = {
  houseLight: [255, 194, 112],
  floor: { back: [70, 24, 22], front: [122, 38, 34], lip: [86, 50, 28] },
  ground: "#1a0b0a",
  backdropGlow: 0.2,
  lineUp: "lounge",
  paintBackdrop: paintHall,
  paintForeground: paintDrapes,
  drawProps: drawChandeliers,
  drawScreenFrame(frame, screen) {
    // A carved frame, like a painting in a museum.
    const { paint } = frame.brush;
    drawScreenLight(frame, screen, CANDLE_LIGHT);
    const carved = paint.createLinearGradient(screen.x, screen.y, screen.x + screen.width, screen.y + screen.height);
    for (const [stop, color] of [
      [0, "#f6d48a"],
      [0.3, "#a8702c"],
      [0.6, "#f0c470"],
      [1, "#7a4a1c"],
    ] as const) {
      carved.addColorStop(stop, color);
    }
    drawBorder(paint, screen, 14, carved);
    drawBorder(paint, screen, 4, "#3a1d10");
  },
  entrance: {
    ground: 0.74,
    sign: { color: "#ffd98f", glow: "#ff9d2e", light: "#fff7e0" },
    paint({ layout: { centerX, height, width }, paint }) {
      const ground = height * 0.74;
      fillSky(paint, width, ground, ["#1b0e10", "#3a1c18", "#2a1412"]);
      const door = doorHeight(width, height);
      // Columns carry an arch over the door.
      for (const share of [-1.7, -1, 1, 1.7]) {
        const x = centerX + share * door * 0.62;
        fillRectangle(paint, x - door * 0.05, ground - door * 1.35, door * 0.1, door * 1.35, ["#c08a4a", "#5e3620"]);
        fillRectangle(paint, x - door * 0.075, ground - door * 1.4, door * 0.15, door * 0.06, ["#e3b56c", "#8a5a30"]);
        fillRectangle(paint, x - door * 0.075, ground - door * 0.05, door * 0.15, door * 0.05, ["#a8743c", "#5e3620"]);
      }
      fillRectangle(paint, centerX - door * 1.2, ground - door * 1.5, door * 2.4, door * 0.1, ["#d9a55c", "#7a4a26"]);
      paintDoor(paint, centerX, ground, door, { frame: "#5e3620", leaf: "#8c2a28", light: ["#ffe6ae", "#e89a48"] });
      for (const side of [-1, 1]) halo(paint, centerX + side * door * 0.84, ground - door * 0.9, door * 0.5, CANDLE_LIGHT, 0.6);
    },
  },
};

function paintHall({ layout: { centerX, halfStage, stageY, width }, paint }: Canvas): void {
  const base = stageY + 4;
  fillSky(paint, width, base, ["#2a100e", "#4a1c16", "#38140f"]);
  // Rays from behind the singer, in two shades of gold.
  paint.save();
  paint.beginPath();
  outlineArch(paint, centerX, base, Math.min(halfStage * 0.86, width * 0.46), stageY * 0.94);
  paint.clip();
  const reach = Math.max(halfStage, stageY) * 1.4;
  for (let ray = 0; ray < RAYS; ray += 1) {
    const [from, to] = [Math.PI + (ray / RAYS) * Math.PI, Math.PI + ((ray + 1) / RAYS) * Math.PI];
    paint.fillStyle = ray % 2 ? "#8a4a22" : "#b8752f";
    paint.beginPath();
    paint.moveTo(centerX, stageY * 0.86);
    paint.lineTo(centerX + Math.cos(from) * reach, stageY * 0.86 + Math.sin(from) * reach);
    paint.lineTo(centerX + Math.cos(to) * reach, stageY * 0.86 + Math.sin(to) * reach);
    paint.fill();
  }
  halo(paint, centerX, stageY * 0.72, halfStage * 0.95, [255, 222, 150], 0.75);
  fillRectangle(paint, 0, stageY * 0.86, width, base - stageY * 0.86, ["#4a1f16", "#2c110d"]);
  paint.restore();
  for (const share of ARCHES) {
    paint.strokeStyle = css(GOLD, share);
    paint.lineWidth = 3 + share * 6;
    paint.beginPath();
    outlineArch(
      paint,
      centerX,
      base,
      Math.min(halfStage * 0.86, width * 0.46) * (0.4 + share * 0.6),
      stageY * 0.94 * (0.5 + share * 0.5),
    );
    if (share === 1) paint.stroke();
    else {
      paint.globalAlpha = 0.5;
      paint.stroke();
      paint.globalAlpha = 1;
    }
  }
  // Panelled walls beyond the arch.
  paint.strokeStyle = "#9a6230";
  paint.lineWidth = 2;
  for (const side of [-1, 1]) {
    for (let panel = 0; panel < 3; panel += 1) {
      const x = centerX + side * (halfStage * 0.95 + panel * halfStage * 0.26);
      paint.strokeRect(x - halfStage * 0.09, stageY * 0.3, halfStage * 0.18, stageY * 0.46);
    }
  }
}

function outlineArch(paint: Paint, x: number, base: number, half: number, height: number): void {
  const curve = Math.min(half, height);
  paint.moveTo(x - half, base);
  paint.lineTo(x - half, base - height + curve * 0.62);
  paint.bezierCurveTo(x - half, base - height + curve * 0.2, x - half * 0.55, base - height, x, base - height);
  paint.bezierCurveTo(
    x + half * 0.55,
    base - height,
    x + half,
    base - height + curve * 0.2,
    x + half,
    base - height + curve * 0.62,
  );
  paint.lineTo(x + half, base);
}

/** Heavy curtains gathered to both sides, and a scalloped valance with a fringe. */
function paintDrapes({ layout: { centerX, halfStage, stageY, width }, paint }: Canvas): void {
  const inner = Math.min(halfStage * 0.92, width * 0.46);
  for (const side of [-1, 1]) paintDrape(paint, centerX + side * inner, side < 0 ? 0 : width, stageY);
  const drop = stageY * 0.1;
  const scallops = Math.max(5, Math.round(width / 170));
  for (let scallop = 0; scallop < scallops; scallop += 1) {
    const [from, to] = [(scallop / scallops) * width, ((scallop + 1) / scallops) * width];
    const cloth = paint.createLinearGradient(from, 0, to, 0);
    cloth.addColorStop(0, "#5a121a");
    cloth.addColorStop(0.5, "#b03036");
    cloth.addColorStop(1, "#5a121a");
    paint.fillStyle = cloth;
    paint.beginPath();
    paint.moveTo(from, 0);
    paint.lineTo(from, drop * 0.7);
    paint.quadraticCurveTo((from + to) / 2, drop * 1.7, to, drop * 0.7);
    paint.lineTo(to, 0);
    paint.fill();
    paint.strokeStyle = css(GOLD);
    paint.lineWidth = 4;
    paint.beginPath();
    paint.moveTo(from, drop * 0.7);
    paint.quadraticCurveTo((from + to) / 2, drop * 1.7, to, drop * 0.7);
    paint.stroke();
  }
}

/** One curtain between `edge` and `wall`, held back by a golden cord. */
function paintDrape(paint: Paint, edge: number, wall: number, height: number): void {
  const outer = wall + (wall - edge) * 0.4;
  const tie = height * 0.58;
  /** Where a fold is at a height; 0 is the free edge and 1 the wall. */
  const foldAt = (share: number) => ({
    top: edge + (outer - edge) * (share * 1.35 - 0.35),
    tied: edge + (outer - edge) * (0.34 + share * 0.66),
    bottom: edge + (outer - edge) * (0.16 + share * 0.84),
  });
  for (let fold = 0; fold < FOLDS; fold += 1) {
    const [from, to] = [foldAt(fold / FOLDS), foldAt((fold + 1) / FOLDS)];
    const cloth = paint.createLinearGradient(from.tied, 0, to.tied, 0);
    cloth.addColorStop(0, "#5c121b");
    cloth.addColorStop(0.45, "#bd343a");
    cloth.addColorStop(1, "#430c14");
    paint.fillStyle = cloth;
    paint.beginPath();
    paint.moveTo(from.top, 0);
    paint.bezierCurveTo(from.top, height * 0.3, from.tied, height * 0.42, from.tied, tie);
    paint.quadraticCurveTo(from.bottom, height * 0.72, from.bottom, height);
    paint.lineTo(to.bottom, height);
    paint.quadraticCurveTo(to.bottom, height * 0.72, to.tied, tie);
    paint.bezierCurveTo(to.tied, height * 0.42, to.top, height * 0.3, to.top, 0);
    paint.closePath();
    paint.fill();
  }
  paint.strokeStyle = css(GOLD);
  paint.lineWidth = 8;
  paint.lineCap = "round";
  paint.beginPath();
  paint.moveTo(foldAt(0).tied, tie + 2);
  paint.quadraticCurveTo((foldAt(0).tied + outer) / 2, tie + 16, outer, tie - 10);
  paint.stroke();
}

function drawChandeliers({ brush, drift, layout: { centerX, halfStage, singerSize, stageY }, mood, places }: Frame): void {
  // The singer and a screen would stand in front of one in the middle.
  if (places.screen && !places.band) return;
  const { paint } = brush;
  const level = 0.35 + mood.house * 0.6 + mood.stage * 0.25;
  const size = Math.min(singerSize * 0.24, halfStage * 0.2);
  for (const side of [-1, 1]) {
    const [x, y] = [centerX + side * halfStage * 0.5, stageY * 0.3];
    paint.strokeStyle = css(mix([90, 56, 24], GOLD, level));
    paint.lineWidth = 2.5;
    paint.beginPath();
    paint.moveTo(x, 0);
    paint.lineTo(x, y);
    for (const reach of [1, 0.55]) {
      paint.moveTo(x - size * reach, y - size * 0.12);
      paint.quadraticCurveTo(x, y + size * 0.5 * reach, x + size * reach, y - size * 0.12);
    }
    paint.stroke();
    brush.dot(x, y + size * 0.3, 4, css(GOLD, level));
    for (const arm of [-1, -0.55, 0, 0.55, 1]) {
      const [flameX, flameY] = [x + arm * size, y - size * 0.24 + (arm === 0 ? size * 0.12 : 0)];
      const flicker = 1 + Math.sin(drift * 6 + arm * 9 + side) * 0.08;
      paint.fillStyle = css([255, 244, 214], Math.min(1, level + 0.2));
      paint.beginPath();
      paint.ellipse(flameX, flameY, 2.4, 5 * flicker, 0, 0, FULL_TURN);
      paint.fill();
      brush.addLight(() => brush.glow(flameX, flameY, 26 * flicker, 26 * flicker, CANDLE_LIGHT, 0.6 * level));
    }
    brush.addLight(() => brush.glow(x, y, size * 3, size * 3, CANDLE_LIGHT, 0.24 * level));
  }
}

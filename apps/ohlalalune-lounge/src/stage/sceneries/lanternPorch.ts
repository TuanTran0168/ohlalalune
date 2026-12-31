import type { Paint } from "@/stage/drawing/brush";
import type { Random } from "@/stage/drawing/random";

import { doorHeight, drawBorder, drawScreenLight, fillRectangle, fillSky, halo, paintDoor, paintLantern } from "./pieces";
import type { Scenery } from "./scenery";

const SILKS = [
  ["#fff0b8", "#f0a23c", "#9a5418"],
  ["#ffd49a", "#e8553f", "#8e1e2c"],
  ["#e6f0c0", "#7fa85a", "#38562c"],
  ["#ffe0d0", "#d9789a", "#7a2c50"],
] as const;

/** A yellow-walled porch in an old quarter, under silk lanterns. */
export const lanternPorch: Scenery = {
  houseLight: [255, 190, 104],
  floor: { back: [34, 20, 14], front: [70, 40, 24], lip: [54, 28, 18] },
  ground: "#160c0a",
  backdropGlow: 0.24,
  lineUp: "acoustic",
  paintBackdrop({ layout: { stageY, width }, paint, random }) {
    paintWall(paint, random, width, stageY + 4);
    const shutterWidth = Math.min(width * 0.12, 110);
    for (const share of [0.12, 0.88]) paintShutter(paint, width * share, stageY * 0.36, shutterWidth, stageY * 0.44);
    fillSky(paint, width, stageY + 4, ["#160a08bb", "#160a0833", "#160a0888"]);
  },
  paintForeground({ layout, paint, random }) {
    paintTiles(paint, layout.width, Math.max(18, layout.height * 0.035));
    paintVine(paint, random, layout.width, Math.max(18, layout.height * 0.035));
    const count = Math.max(4, Math.round(layout.width / 190));
    for (let index = 0; index < count; index += 1) {
      const isMiddle = Math.abs((index + 0.5) / count - 0.5) < 0.36;
      // Lanterns in the middle would cover the screen.
      if (isMiddle) continue;
      const size = 13 + random() * 8;
      const x = ((index + 0.5) / count) * layout.width;
      const y = layout.height * (0.12 + random() * 0.1);
      paint.fillStyle = "#1c100c";
      paint.fillRect(x - 1, 0, 2, y - size);
      paintLantern(paint, x, y, size, SILKS[index % SILKS.length] ?? SILKS[0]);
    }
  },
  drawScreenFrame(frame, screen) {
    // An open wooden window.
    const { paint } = frame.brush;
    drawScreenLight(frame, screen, [255, 214, 150]);
    drawBorder(paint, screen, 14, "#2c1810");
    drawBorder(paint, screen, 10, "#7a4a2a");
    drawBorder(paint, screen, 4, "#3a2115");
    const leaf = Math.min(46, Math.max(0, (frame.layout.width - screen.width) / 2 - 24));
    if (leaf < 14) return;
    for (const x of [screen.x - 16 - leaf, screen.x + screen.width + 16])
      paintShutter(paint, x + leaf / 2, screen.y, leaf, screen.height);
  },
  entrance: {
    ground: 0.72,
    sign: { color: "#ffc46b", glow: "#ff8a2a", light: "#fff4dc" },
    paint({ layout: { centerX, height, width }, paint, random }) {
      const ground = height * 0.72;
      fillSky(paint, width, ground, ["#0e1226", "#2a2038"]);
      const wallTop = ground - height * 0.5;
      paint.save();
      paint.translate(0, wallTop);
      paintWall(paint, random, width, ground - wallTop);
      paintTiles(paint, width, 26);
      paint.restore();
      const door = doorHeight(width, height);
      for (const side of [-1, 1]) paintShutter(paint, centerX + side * door * 1.15, ground - door * 0.9, door * 0.42, door * 0.5);
      paintDoor(paint, centerX, ground, door, { frame: "#2a1710", leaf: "#5c3620", light: ["#ffe2a6", "#e98f3f"] });
      for (let index = 0; index < 6; index += 1) {
        const offset = index - 2.5;
        paintLantern(
          paint,
          centerX + offset * door * 0.42,
          ground - door * (1.16 + 0.05 * Math.abs(offset)),
          door * 0.07,
          SILKS[index % SILKS.length] ?? SILKS[0],
        );
      }
      halo(paint, centerX, ground, door * 1.4, [255, 190, 110], 0.3);
    },
  },
};

function paintWall(paint: Paint, random: Random, width: number, height: number): void {
  paint.save();
  paint.beginPath();
  paint.rect(0, 0, width, height);
  paint.clip();
  fillRectangle(paint, 0, 0, width, height, ["#d99a3a", "#a86a24"]);
  for (let index = 0; index < 120; index += 1) {
    paint.fillStyle = random() < 0.5 ? "#7a481a1c" : "#ffdc9018";
    paint.beginPath();
    paint.ellipse(random() * width, random() * height, 14 + random() * 80, 8 + random() * 40, random() * 3, 0, Math.PI * 2);
    paint.fill();
  }
  paint.restore();
}

function paintShutter(paint: Paint, x: number, y: number, width: number, height: number): void {
  paint.fillStyle = "#1d2a22";
  paint.fillRect(x - width / 2 - 4, y - 4, width + 8, height + 8);
  fillRectangle(paint, x - width / 2, y, width, height, ["#4d7a5e", "#355745"]);
  paint.fillStyle = "#23392e";
  const slats = Math.max(5, Math.round(height / 13));
  for (let slat = 0; slat < slats; slat += 1)
    paint.fillRect(x - width / 2 + 4, y + 5 + (slat * (height - 8)) / slats, width - 8, 3);
  paint.fillRect(x - 1, y, 2, height);
}

function paintTiles(paint: Paint, width: number, drop: number): void {
  const tile = 22;
  for (let row = 0; row < 2; row += 1) {
    for (let x = (row * -tile) / 2; x < width + tile; x += tile) {
      paint.fillStyle = row ? "#7c3a24" : "#5c2a1c";
      paint.beginPath();
      paint.arc(x + tile / 2, (drop * (row + 1)) / 2 - tile / 4, tile / 2, 0, Math.PI);
      paint.rect(x, (drop * row) / 2 - tile, tile, drop / 2 + tile * 0.75);
      paint.fill();
    }
  }
}

function paintVine(paint: Paint, random: Random, width: number, top: number): void {
  for (const side of [0, 1]) {
    for (let index = 0; index < 90; index += 1) {
      const reach = random();
      const x = side ? width - reach * width * 0.16 : reach * width * 0.16;
      const y = top + random() * (1 - reach) * width * 0.12;
      paint.fillStyle = random() < 0.35 ? "#d94f86" : random() < 0.5 ? "#3f6b3a" : "#2c4d2c";
      paint.beginPath();
      paint.ellipse(x, y, 4 + random() * 4, 3 + random() * 2, random() * 3, 0, Math.PI * 2);
      paint.fill();
    }
  }
}

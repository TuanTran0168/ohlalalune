import type { Paint } from "@/stage/drawing/brush";
import type { Random } from "@/stage/drawing/random";

import { drawBorder, drawScreenLight, fillSky, paintLantern } from "./pieces";
import { paintShutter, paintTiles, paintWall } from "./materials";
import { lanternPorchEntrance } from "./entrances/lanternPorch";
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
  air: [60, 120, 170],
  floor: { back: [34, 20, 14], front: [70, 40, 24], lip: [54, 28, 18] },
  ground: "#160c0a",
  backdropGlow: 0.24,
  lineUp: "folk",
  seating: { chair: "bentwood", color: [156, 92, 52], hasTables: true },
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
  entrance: lanternPorchEntrance,
};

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

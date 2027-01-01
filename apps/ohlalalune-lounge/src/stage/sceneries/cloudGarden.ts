import { type Color, css } from "@/stage/drawing/color";
import type { Frame } from "@/stage/room/frame";

import { paintCloud, paintFlowerBank, paintMountainPine, paintParasol, paintPergola, paintSlope } from "./openAir";
import { drawBorder, fillSky, halo } from "./pieces";
import { cloudGardenEntrance } from "./entrances/cloudGarden";
import type { Canvas, Scenery } from "./scenery";

const SKY = ["#3c86bd", "#6fafd2", "#a3cfdc", "#e9dcc0"] as const;
const CLOUD: Color = [240, 240, 238];
const CLOUD_SHADE: Color = [150, 184, 210];
const SUN: Color = [255, 244, 214];
const LEAVES: readonly Color[] = [
  [52, 92, 56],
  [70, 116, 66],
  [94, 140, 78],
];
const HYDRANGEAS: readonly Color[] = [
  [158, 178, 238],
  [196, 172, 236],
  [246, 236, 246],
  [240, 178, 206],
];
const NEEDLES: readonly [Color, Color] = [
  [38, 74, 54],
  [92, 138, 84],
];
/** The sea of clouds drifts this many widths a second. */
const DRIFT = 0.004;

/** A garden above the clouds in the morning: the only place with the sun up. */
export const cloudGarden: Scenery = {
  houseLight: [255, 232, 196],
  air: [150, 190, 230],
  floor: { back: [126, 98, 74], front: [172, 136, 102], lip: [118, 90, 68] },
  ground: "#26382c",
  backdropGlow: 0.62,
  daylight: 0.8,
  lineUp: "cafe",
  seating: { chair: "crossback", color: [250, 244, 232], hasTables: true },
  paintBackdrop: paintMorning,
  paintForeground({ layout: { height, width }, paint, random }) {
    paintPergola(paint, random, width, height * 0.1, ["#c79a68", "#7d5a3c"], LEAVES);
  },
  drawProps: drawSeaOfClouds,
  drawScreenFrame(frame, screen) {
    // White cloth on a bamboo frame.
    const { paint } = frame.brush;
    paint.strokeStyle = "#b8935c";
    paint.lineWidth = 9;
    paint.lineCap = "round";
    paint.beginPath();
    for (const x of [screen.x - 18, screen.x + screen.width + 18]) {
      paint.moveTo(x, screen.y - 26);
      paint.lineTo(x, frame.layout.stageY);
    }
    paint.moveTo(screen.x - 40, screen.y - 14);
    paint.lineTo(screen.x + screen.width + 40, screen.y - 14);
    paint.stroke();
    drawBorder(paint, screen, 8, "#fbf6ec");
  },
  entrance: cloudGardenEntrance,
};

function paintMorning({ layout: { centerX, halfStage, stageY, width }, paint, random }: Canvas): void {
  const base = stageY + 4;
  fillSky(paint, width, base, SKY);
  halo(paint, width * 0.2, stageY * 0.18, stageY * 0.8, SUN, 0.6);
  for (let cloud = 0; cloud < 7; cloud += 1) {
    const [x, y] = [((cloud + random() * 0.7) / 6.5) * width, stageY * (0.2 + random() * 0.28)];
    const size = stageY * (0.4 + random() * 0.45);
    paintCloud(paint, random, x, y + size * 0.05, size, CLOUD_SHADE, 0.55);
    paintCloud(paint, random, x, y, size * 0.95, CLOUD, 0.8);
  }
  paintSlope(paint, random, width, base, stageY * 0.62, "#7ea9bd");
  paintSlope(paint, random, width, base, stageY * 0.5, "#5c91a0");
  for (let cloud = 0; cloud < 12; cloud += 1) {
    paintCloud(paint, random, (cloud / 11) * width, stageY * (0.7 + random() * 0.05), stageY * 0.5, CLOUD, 0.42);
  }
  const grass = paint.createLinearGradient(0, stageY * 0.64, 0, base);
  grass.addColorStop(0, "#7fa862");
  grass.addColorStop(1, "#3f6b44");
  paintSlope(paint, random, width, base, stageY * 0.36, grass);
  const side = Math.min(halfStage * 1.02, width * 0.46);
  paintMountainPine(paint, random, centerX - side, base, stageY * 0.86, 1, NEEDLES);
  paintParasol(paint, centerX + side * 0.98, base, stageY * 0.5);
  paintFlowerBank(paint, random, { from: -10, to: width + 10, base, height: stageY * 0.14 }, LEAVES, HYDRANGEAS);
}

/** Clouds lie in the valley and move so slowly that one has to look twice. */
function drawSeaOfClouds({ brush, drift, layout: { stageY, usable, width } }: Frame): void {
  const { paint } = brush;
  const puffs = 9;
  for (let puff = 0; puff < puffs; puff += 1) {
    const x = (((puff / puffs + drift * DRIFT) % 1.3) - 0.15) * width;
    const y = stageY * (0.6 + (puff % 3) * 0.025);
    brush.glow(x, y, width * 0.16 + 60, usable * 0.06, CLOUD, 0.36);
  }
  // Two birds far away.
  paint.strokeStyle = css([70, 96, 120], 0.7);
  paint.lineWidth = 1.6;
  paint.beginPath();
  for (const bird of [0, 1]) {
    const x = ((0.2 + bird * 0.05 + drift * 0.006) % 1.1) * width;
    const y = stageY * (0.26 + bird * 0.04) + Math.sin(drift * 0.4 + bird) * 6;
    const wing = 7 + Math.sin(drift * 5 + bird * 2) * 2;
    paint.moveTo(x - 9, y - wing * 0.5);
    paint.quadraticCurveTo(x - 4, y - wing, x, y);
    paint.quadraticCurveTo(x + 4, y - wing, x + 9, y - wing * 0.5);
  }
  paint.stroke();
}

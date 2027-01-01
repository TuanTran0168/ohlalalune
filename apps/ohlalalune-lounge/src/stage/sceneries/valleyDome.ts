import type { Paint } from "@/stage/drawing/brush";
import { type Color, css, mix, WHITE } from "@/stage/drawing/color";
import type { Frame } from "@/stage/room/frame";

import { valleyDomeEntrance } from "./entrances/valleyDome";
import { dot, paintCloud, paintFlowerBank, paintSlope, paintStreaks } from "./openAir";
import { drawBorder, drawScreenLight, fillRectangle, fillSky, halo, paintStars } from "./pieces";
import type { Canvas, Scenery } from "./scenery";

export const DUSK = ["#2b2a5c", "#5f4f8f", "#b07a9e", "#f0b29a"] as const;
export const DUSK_CLOUDS: readonly Color[] = [
  [250, 190, 180],
  [196, 140, 190],
  [134, 112, 176],
];
export const MIST: Color = [226, 206, 232];
const TOWN_LIGHT: Color = [255, 216, 160];
const BULB: Color = [255, 224, 178];
const LEAVES: readonly Color[] = [
  [48, 62, 66],
  [64, 84, 78],
  [84, 102, 92],
];
const WHITE_FLOWERS: readonly Color[] = [
  [255, 250, 246],
  [232, 214, 246],
  [255, 226, 220],
];
/** How many hoops carry the clear roof, one behind the other. */
const HOOPS = 4;
const BULBS_ON_HOOP = 21;

/** A round stage under a clear arched roof. Behind it the ground falls away into a valley at dusk. */
export const valleyDome: Scenery = {
  houseLight: [255, 214, 182],
  air: [130, 100, 190],
  floor: { back: [92, 78, 92], front: [150, 128, 132], lip: [214, 204, 210] },
  ground: "#232036",
  backdropGlow: 0.58,
  daylight: 0.4,
  lineUp: "modern",
  seating: { chair: "crossback", color: [250, 246, 250], hasTables: false, curve: 0.045 },
  paintBackdrop(canvas) {
    paintValley(canvas);
    paintRoof(canvas);
  },
  drawProps: drawHoopLights,
  drawScreenFrame(frame, screen) {
    // A white sheet on two slim masts.
    const { paint } = frame.brush;
    drawScreenLight(frame, screen, [240, 216, 236]);
    for (const x of [screen.x - 20, screen.x + screen.width + 12])
      fillRectangle(paint, x, screen.y - 18, 8, frame.layout.stageY - screen.y + 18, ["#f4eef2", "#a89cb0"]);
    drawBorder(paint, screen, 7, "#f4eef2");
  },
  entrance: valleyDomeEntrance,
};

function paintValley({ layout: { centerX, stageY, width }, paint, random }: Canvas): void {
  const base = stageY + 4;
  const horizon = stageY * 0.66;
  fillSky(paint, width, horizon + 6, DUSK);
  paintStars(paint, random, width, stageY * 0.3, 60);
  halo(paint, centerX, horizon, stageY * 0.9, [255, 196, 160], 0.5);
  paintStreaks(paint, random, width, stageY * 0.18, horizon * 0.95, 20, DUSK_CLOUDS);
  for (const [rise, color] of [
    [0.5, "#8b74a8"],
    [0.42, "#6a5a92"],
    [0.34, "#4c4478"],
  ] as const)
    paintSlope(paint, random, width, base, stageY * rise, color);
  for (let cloud = 0; cloud < 9; cloud += 1)
    paintCloud(paint, random, (cloud / 8) * width, stageY * (0.74 + random() * 0.05), stageY * 0.5, MIST, 0.34);
  paintSlope(paint, random, width, base, stageY * 0.24, "#332f58");
  const houses = Math.round(width * 0.16);
  for (let house = 0; house < houses; house += 1) {
    const size = 0.7 + random() * 1.1;
    dot(paint, random() * width, stageY * (0.83 + random() * 0.1), size, css(TOWN_LIGHT, 0.45 + random() * 0.5));
  }
  paintFlowerBank(paint, random, { from: -10, to: width + 10, base, height: stageY * 0.12 }, LEAVES, WHITE_FLOWERS);
}

interface Hoop {
  half: number;
  top: number;
}

/** The hoops get smaller towards the valley. */
function hoopsOf({ centerX, halfStage, stageY }: Pick<Canvas["layout"], "centerX" | "halfStage" | "stageY">): Hoop[] {
  return Array.from({ length: HOOPS }, (_, index) => {
    const near = 1 - index / HOOPS;
    return { half: Math.min(centerX * 1.04, halfStage * 1.5) * (0.62 + near * 0.38), top: stageY * (0.02 + (1 - near) * 0.2) };
  });
}

/** Where on a hoop something hangs: 0 is its left foot, 1 its right one. */
function pointOnHoop(centerX: number, foot: number, { half, top }: Hoop, share: number): readonly [number, number] {
  const angle = Math.PI * (1 + share);
  // The feet stand upright, and the top is flatter than a circle.
  return [centerX + Math.cos(angle) * half, foot + Math.sin(angle) * (foot - top)];
}

function traceHoop(paint: Paint, centerX: number, foot: number, hoop: Hoop): void {
  const steps = 32;
  for (let step = 0; step <= steps; step += 1) {
    const [x, y] = pointOnHoop(centerX, foot, hoop, step / steps);
    if (step === 0) paint.moveTo(x, y);
    else paint.lineTo(x, y);
  }
}

function paintRoof({ layout, paint }: Canvas): void {
  const { centerX, stageY } = layout;
  const hoops = hoopsOf(layout);
  // Clear sheets between the hoops catch a little of the sky.
  hoops.slice(1).forEach((hoop, index) => {
    const nearer = hoops[index];
    if (!nearer) return;
    paint.fillStyle = css(WHITE, 0.05 + index * 0.015);
    paint.beginPath();
    traceHoop(paint, centerX, stageY, nearer);
    traceHoop(paint, centerX, stageY, hoop);
    paint.fill("evenodd");
    const ribs = 12;
    paint.strokeStyle = css([240, 232, 246], 0.34);
    paint.lineWidth = 1.5;
    paint.beginPath();
    for (let rib = 0; rib <= ribs; rib += 1) {
      paint.moveTo(...pointOnHoop(centerX, stageY, nearer, rib / ribs));
      paint.lineTo(...pointOnHoop(centerX, stageY, hoop, rib / ribs));
      // Every second pane has a cross brace, like the lattice of a real one.
      if (rib < ribs && rib % 2) {
        paint.moveTo(...pointOnHoop(centerX, stageY, nearer, rib / ribs));
        paint.lineTo(...pointOnHoop(centerX, stageY, hoop, (rib + 1) / ribs));
      }
    }
    paint.stroke();
  });
  hoops.forEach((hoop, index) => {
    for (const [thickness, color] of [
      [9 - index * 1.8, "#8d80a4"],
      [5 - index, "#f6f0f6"],
    ] as const) {
      paint.strokeStyle = color;
      paint.lineWidth = thickness;
      paint.beginPath();
      traceHoop(paint, centerX, stageY, hoop);
      paint.stroke();
    }
  });
}

/** Small bulbs along the first hoop and the last one. */
function drawHoopLights({ brush, drift, layout, mood }: Frame): void {
  const level = 0.3 + mood.house * 0.5 + mood.stage * 0.3;
  const hoops = hoopsOf(layout);
  for (const hoop of [hoops[0], hoops[HOOPS - 1]]) {
    if (!hoop) continue;
    for (let bulb = 1; bulb < BULBS_ON_HOOP; bulb += 1) {
      const [x, y] = pointOnHoop(layout.centerX, layout.stageY, hoop, bulb / BULBS_ON_HOOP);
      const shine = level * (0.82 + 0.18 * Math.sin(drift * 1.2 + bulb * 1.7));
      brush.addLight(() => brush.glow(x, y, 18, 18, BULB, shine * 0.6));
      brush.dot(x, y, 2.4, css(mix([120, 92, 90], [255, 246, 226], shine)));
    }
  }
}

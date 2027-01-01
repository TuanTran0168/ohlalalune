import type { Paint } from "@/stage/drawing/brush";
import { type Color, css } from "@/stage/drawing/color";
import type { Random } from "@/stage/drawing/random";
import type { Frame } from "@/stage/room/frame";

import { beachEveningEntrance } from "./entrances/beachEvening";
import { drawFlame } from "./entrances/parts";
import { dot, paintStreaks } from "./openAir";
import { drawBorder, drawScreenLight, drawStringLights, fillRectangle, fillSky, halo } from "./pieces";
import type { Canvas, Scenery } from "./scenery";

const SKY = ["#1f3f6e", "#4f7f9e", "#e5a583", "#ffc98a"] as const;
const SUN: Color = [255, 206, 130];
const CLOUDS: readonly Color[] = [
  [255, 178, 140],
  [240, 140, 130],
  [120, 130, 170],
];
const LAMP: Color = [255, 206, 138];
const FOAM: Color = [255, 240, 224];
/** As shares of the height of the stage. */
const HORIZON = 0.6;
const SHORE = 0.9;
const WAVES = 4;
/** One wave needs this many seconds from the open sea to the sand. */
const WAVE_SECONDS = 11;
const GLINTS = 18;

/** Boards on the sand, palms on both sides, and the sun touching the sea. */
export const beachEvening: Scenery = {
  houseLight: [255, 198, 134],
  air: [90, 120, 180],
  floor: { back: [120, 84, 58], front: [182, 136, 94], lip: [126, 88, 60] },
  ground: "#3a2c28",
  backdropGlow: 0.58,
  daylight: 0.45,
  lineUp: "acoustic",
  seating: { chair: "deck", color: [222, 150, 104], hasTables: false },
  paintBackdrop: paintSea,
  drawProps(frame) {
    drawWaves(frame);
    drawStringLights(frame, frame.layout.stageY * 0.06, 24, LAMP, 2);
    drawTorches(frame);
  },
  drawScreenFrame(frame, screen) {
    // A sail between two bamboo poles.
    const { paint } = frame.brush;
    drawScreenLight(frame, screen, [255, 220, 180]);
    for (const x of [screen.x - 24, screen.x + screen.width + 14])
      fillRectangle(paint, x, screen.y - 26, 10, frame.layout.stageY - screen.y + 26, ["#c9a468", "#7a5c34"]);
    fillRectangle(paint, screen.x - 40, screen.y - 22, screen.width + 80, 9, ["#d8b47a", "#8a6a3e"]);
    drawBorder(paint, screen, 8, "#fbf2e0");
  },
  entrance: beachEveningEntrance,
};

function paintSea({ layout: { centerX, halfStage, stageY, width }, paint, random }: Canvas): void {
  const horizon = stageY * HORIZON;
  fillSky(paint, width, horizon, SKY);
  halo(paint, centerX, horizon, stageY * 0.85, SUN, 0.75);
  paintStreaks(paint, random, width, stageY * 0.1, horizon * 0.94, 22, CLOUDS);
  paint.save();
  paint.beginPath();
  paint.rect(0, 0, width, horizon);
  paint.clip();
  dot(paint, centerX, horizon - stageY * 0.012, stageY * 0.07, "#fff0c0");
  paint.restore();
  const sea = paint.createLinearGradient(0, horizon, 0, stageY * SHORE);
  for (const [stop, color] of [
    [0, "#c98f7c"],
    [0.3, "#4f7c92"],
    [1, "#2c6a7c"],
  ] as const)
    sea.addColorStop(stop, color);
  paint.fillStyle = sea;
  paint.fillRect(0, horizon, width, stageY * SHORE - horizon + 2);
  // An island far away.
  paint.fillStyle = "#5a6a86";
  paint.beginPath();
  paint.ellipse(centerX + halfStage * 0.86, horizon + 1, stageY * 0.2, stageY * 0.045, 0, Math.PI, 0);
  paint.ellipse(centerX + halfStage * 1.05, horizon + 1, stageY * 0.13, stageY * 0.075, 0, Math.PI, 0);
  paint.fill();
  fillRectangle(paint, 0, stageY * SHORE, width, stageY * (1 - SHORE) + 6, ["#d9b48c", "#a87f5c"]);
  const side = Math.min(halfStage * 1.02, width * 0.45);
  paintPalm(paint, random, centerX - side, stageY + 4, stageY * 0.92, 1);
  paintPalm(paint, random, centerX - side * 1.24, stageY + 4, stageY * 0.66, -1);
  paintPalm(paint, random, centerX + side * 1.06, stageY + 4, stageY * 0.82, -1);
}

/** A coconut palm: a thin trunk that leans to the light, and long leaves that hang. */
export function paintPalm(paint: Paint, random: Random, x: number, base: number, height: number, lean: number): void {
  const [topX, topY] = [x + lean * height * 0.24, base - height];
  paint.fillStyle = "#4a3428";
  paint.beginPath();
  const bend = x + lean * height * 0.05;
  paint.moveTo(x - height * 0.03, base);
  paint.quadraticCurveTo(bend - height * 0.016, base - height * 0.58, topX - height * 0.01, topY);
  paint.lineTo(topX + height * 0.01, topY);
  paint.quadraticCurveTo(bend + height * 0.016, base - height * 0.58, x + height * 0.03, base);
  paint.fill();
  const leaves = 11;
  paint.lineCap = "round";
  for (let leaf = 0; leaf < leaves; leaf += 1) {
    const angle = Math.PI * (1.06 + (leaf / (leaves - 1)) * 0.88) + (random() - 0.5) * 0.14;
    const long = height * (0.3 + random() * 0.07);
    const [tipX, tipY] = [
      topX + Math.cos(angle) * long,
      topY + Math.sin(angle) * long * 0.42 + long * (0.3 + Math.abs(Math.cos(angle)) * 0.42),
    ];
    const [bendX, bendY] = [topX + Math.cos(angle) * long * 0.56, topY + Math.sin(angle) * long * 0.66];
    paint.strokeStyle = leaf % 3 === 1 ? "#4c7a50" : "#2c5240";
    paint.lineWidth = Math.max(1.2, height * 0.006);
    paint.beginPath();
    const fringes = 18;
    for (let fringe = 1; fringe <= fringes; fringe += 1) {
      const share = fringe / fringes;
      const [a, b, c] = [(1 - share) ** 2, 2 * share * (1 - share), share ** 2];
      const [leafX, leafY] = [a * topX + b * bendX + c * tipX, a * topY + b * bendY + c * tipY];
      const reach = long * 0.2 * Math.sin(Math.PI * (0.12 + share * 0.84));
      for (const turn of [-0.35, 0.35]) {
        paint.moveTo(leafX, leafY);
        paint.lineTo(leafX + Math.cos(angle) * reach * 0.6 + turn * reach * 0.5, leafY + reach * 0.9);
      }
    }
    paint.moveTo(topX, topY);
    paint.quadraticCurveTo(bendX, bendY, tipX, tipY);
    paint.stroke();
  }
  for (const nut of [-1, 0.2, 1.2]) dot(paint, topX + nut * height * 0.016, topY + height * 0.018, height * 0.015, "#3a281e");
}

/** Lines of foam come in, widen and fade on the sand. The sun lies on the water. */
function drawWaves({ brush, drift, layout: { centerX, stageY, width } }: Frame): void {
  const { paint } = brush;
  const [horizon, shore] = [stageY * HORIZON, stageY * SHORE];
  for (let wave = 0; wave < WAVES; wave += 1) {
    const way = (drift / WAVE_SECONDS + wave / WAVES) % 1;
    const y = horizon + (shore - horizon) * (0.16 + 0.9 * way ** 1.5);
    paint.strokeStyle = css(FOAM, 0.55 * Math.sin(Math.PI * way));
    paint.lineWidth = 1 + way * 4;
    paint.beginPath();
    for (let step = 0; step <= 16; step += 1) {
      const x = (step / 16) * width;
      paint.lineTo(x, y + Math.sin(step * 1.1 + wave * 2 + drift * 0.3) * (1 + way * 5));
    }
    paint.stroke();
  }
  brush.addLight(() => {
    for (let glint = 0; glint < GLINTS; glint += 1) {
      const share = (glint + 0.5) / GLINTS;
      const sway = Math.sin(drift * 1.2 + glint * 1.7) * stageY * (0.01 + share * 0.04);
      const shine = 0.34 + 0.22 * Math.sin(drift * 1.4 + glint * 2.3);
      brush.glow(centerX + sway, horizon + share * (shore - horizon), stageY * (0.06 + share * 0.16), stageY * 0.009, SUN, shine);
    }
  });
}

function drawTorches({ brush, drift, layout: { centerX, halfStage, stageY, width } }: Frame): void {
  const { paint } = brush;
  const side = Math.min(halfStage * 0.98, width * 0.47);
  for (const direction of [-1, 1]) {
    const x = centerX + direction * side;
    fillRectangle(paint, x - 3.5, stageY * 0.68, 7, stageY * 0.34, ["#b8935c", "#5c4226"]);
    fillRectangle(paint, x - 8, stageY * 0.66, 16, stageY * 0.05, ["#6a4a2c", "#3a2818"]);
    drawFlame(brush, x, stageY * 0.665, stageY * 0.075, drift);
  }
}

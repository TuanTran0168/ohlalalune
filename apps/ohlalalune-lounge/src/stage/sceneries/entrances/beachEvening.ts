import type { Paint } from "@/stage/drawing/brush";
import { type Color, css } from "@/stage/drawing/color";
import { paintPalm } from "@/stage/sceneries/beachEvening";
import { dot, paintBlossom, paintStreaks } from "@/stage/sceneries/openAir";
import { fillRectangle, fillSky, halo } from "@/stage/sceneries/pieces";
import type { DoorPlace, Entrance } from "@/stage/sceneries/scenery";

import { drawFlame, paintLeavesAlong, paintPath, SIDES } from "./parts";

const SKY = ["#1f3f6e", "#4f7f9e", "#e5a583", "#ffc98a"] as const;
const SUN: Color = [255, 206, 130];
const CLOUDS: readonly Color[] = [
  [255, 178, 140],
  [240, 140, 130],
];
const LEAVES: readonly Color[] = [
  [52, 92, 66],
  [84, 128, 82],
];
const FRANGIPANI: readonly Color[] = [
  [255, 250, 236],
  [255, 222, 150],
];
const BAMBOO = ["#d8b47a", "#8a6a3e"] as const;
/** How far the sea reaches up from the sand, in heights of a usual door. */
const SEA = { far: 0.52, near: 0.2 };
/** The torches stand this far from the middle. */
const TORCH_AT = 0.68;
const WAVE_SECONDS = 9;

/** Four poles of bamboo with white cloth, where the sand begins. The cloth never hangs still. */
export const beachEveningEntrance: Entrance = {
  ground: 0.76,
  sign: { color: "#fff0d4", glow: "#ff9a5a", light: "#ffffff" },
  doorway: { width: 0.9, height: 1.02, isOpenAir: true, opens: "open" },
  paintStreet({ layout: { width }, paint, random }, door) {
    const { street, unit, x } = door;
    const [horizon, shore] = [street - unit * SEA.far, street - unit * SEA.near];
    fillSky(paint, width, horizon, SKY);
    halo(paint, x, horizon, unit * 1.7, SUN, 0.75);
    paintStreaks(paint, random, width, street * 0.16, horizon * 0.95, 16, CLOUDS);
    paint.fillStyle = "#fff0c0";
    paint.beginPath();
    paint.arc(x, horizon, unit * 0.13, Math.PI, 0);
    paint.fill();
    fillRectangle(paint, 0, horizon, width, shore - horizon, ["#b98a80", "#2c6a7c"]);
    fillRectangle(paint, 0, shore, width, street - shore, ["#e6c49a", "#b88c64"]);
    paintPalm(paint, random, x - unit * 1.5, street, unit * 1.42, 1);
    paintPalm(paint, random, x + unit * 1.56, street, unit * 1.2, -1);
    for (let shell = 0; shell < 22; shell += 1)
      dot(paint, random() * width, shore + random() * (street - shore), 0.8 + random() * 1.4, "#fff2dccc");
    paintPath(paint, door, [206, 160, 112], 0.55);
  },
  paintGate({ paint, random }, { street, top, unit, width, x }) {
    for (const side of SIDES) {
      for (const [away, thick] of [
        [0.02, 0.042],
        [0.14, 0.034],
      ] as const) {
        const post = x + side * (width / 2 + unit * away);
        fillRectangle(paint, post - (unit * thick) / 2, top - unit * 0.1, unit * thick, street - top + unit * 0.1, BAMBOO);
        paint.fillStyle = "#5c4226";
        for (let joint = 1; joint < 6; joint += 1)
          paint.fillRect(post - unit * thick * 0.6, top + ((street - top) * joint) / 6, unit * thick * 1.2, unit * 0.008);
      }
      // A rope of leaves winds around the outer pole.
      const pole = x + side * (width / 2 + unit * 0.14);
      paintLeavesAlong(
        paint,
        random,
        [
          [pole, top],
          [pole + side * unit * 0.02, top + unit * 0.44],
        ],
        unit * 0.045,
        LEAVES,
        FRANGIPANI,
        0.4,
      );
    }
    for (const y of [top - unit * 0.07, top + unit * 0.02])
      fillRectangle(paint, x - width / 2 - unit * 0.26, y, width + unit * 0.52, unit * 0.034, BAMBOO);
    paintLeavesAlong(
      paint,
      random,
      [
        [x - width / 2 - unit * 0.2, top - unit * 0.06],
        [x - width * 0.1, top - unit * 0.04],
      ],
      unit * 0.055,
      LEAVES,
      FRANGIPANI,
      0.5,
    );
    for (let flower = 0; flower < 12; flower += 1)
      paintBlossom(
        paint,
        x + (flower % 2 ? 1 : -1) * unit * (0.5 + random() * 0.5),
        street - unit * random() * 0.05,
        unit * 0.018,
        FRANGIPANI[flower % 2] ?? SUN,
      );
  },
  drawLife({ brush, door, drift, layout: { width } }) {
    const { paint } = brush;
    const { street, unit, x } = door;
    drawFoam(paint, door, width, drift);
    for (const side of SIDES) drawCloth(paint, door, side, drift);
    for (const side of SIDES) {
      const torch = x + side * unit * (TORCH_AT + 0.1);
      fillRectangle(paint, torch - unit * 0.014, street - unit * 0.56, unit * 0.028, unit * 0.56, ["#b8935c", "#5c4226"]);
      drawFlame(brush, torch, street - unit * 0.55, unit * 0.16, drift);
    }
  },
};

function drawFoam(paint: Paint, { street, unit }: DoorPlace, width: number, drift: number): void {
  const [horizon, shore] = [street - unit * SEA.far, street - unit * SEA.near];
  for (const start of [0, 0.5]) {
    const way = (drift / WAVE_SECONDS + start) % 1;
    const y = horizon + (shore - horizon) * (0.3 + 0.76 * way ** 1.4);
    paint.strokeStyle = css([255, 244, 230], 0.6 * Math.sin(Math.PI * way));
    paint.lineWidth = 1 + way * 3;
    paint.beginPath();
    for (let step = 0; step <= 12; step += 1)
      paint.lineTo((step / 12) * width, y + Math.sin(step * 1.3 + start * 9 + drift * 0.4) * (1 + way * 3));
    paint.stroke();
  }
}

/** A long white cloth, tied to its pole at half the height. The wind from the sea lifts its hem. */
function drawCloth(paint: Paint, { street, top, unit, width, x }: DoorPlace, side: number, drift: number): void {
  const pole = x + side * (width / 2);
  const wind = Math.sin(drift * 0.9 + side) * 0.5 + Math.sin(drift * 1.7 + side * 2) * 0.25;
  const tied = top + (street - top) * 0.52;
  const hem = unit * (0.17 + wind * 0.07);
  for (const [share, alpha] of [
    [1, 0.72],
    [0.6, 0.6],
  ] as const) {
    paint.fillStyle = css([255, 250, 240], alpha);
    paint.beginPath();
    paint.moveTo(pole, top);
    paint.quadraticCurveTo(x + side * width * 0.3 * share, top + unit * 0.12, x + side * unit * 0.02, top);
    paint.bezierCurveTo(
      x + side * width * 0.2 * share,
      top + unit * 0.24,
      pole - side * unit * 0.08 * share,
      tied - unit * 0.2,
      pole - side * unit * 0.03,
      tied,
    );
    paint.bezierCurveTo(
      pole - side * unit * 0.05,
      tied + unit * 0.14,
      pole - side * hem * share,
      street - unit * 0.2,
      pole - side * hem * share * 1.15,
      street - unit * (0.03 + Math.max(0, wind) * 0.05),
    );
    paint.lineTo(pole + side * unit * 0.02, street - unit * 0.01);
    paint.closePath();
    paint.fill();
  }
  fillRectangle(paint, pole - unit * 0.035, tied - unit * 0.012, unit * 0.07, unit * 0.026, ["#d8a05c", "#a8743c"]);
}

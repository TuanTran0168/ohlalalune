import type { Color } from "@/stage/drawing/color";
import { FULL_TURN } from "@/stage/drawing/numbers";
import { paintShutter, paintTiles, paintWall } from "@/stage/sceneries/materials";
import { fillRectangle, fillSky, halo, paintLantern } from "@/stage/sceneries/pieces";
import type { Entrance } from "@/stage/sceneries/scenery";

import { paintBoards, paintLeavesAlong, SIDES } from "./parts";

const SILKS = [
  ["#fff0b8", "#f0a23c", "#9a5418"],
  ["#ffd49a", "#e8553f", "#8e1e2c"],
  ["#e6f0c0", "#7fa85a", "#38562c"],
  ["#ffe0d0", "#d9789a", "#7a2c50"],
] as const;
const LIGHT: Color = [255, 190, 110];
const LEAVES: readonly Color[] = [
  [44, 77, 44],
  [63, 107, 58],
];
const BOUGAINVILLEA: readonly Color[] = [
  [217, 79, 134],
  [240, 120, 160],
];
const WOOD = ["#6b4026", "#3a2014"] as const;
const LANTERNS = [-0.96, -0.62, -0.3, 0.02, 0.34, 0.66, 0.98] as const;

/** A merchant's house in an old quarter: a front of boards as wide as the room, and lanterns that swing. */
export const lanternPorchEntrance: Entrance = {
  ground: 0.74,
  sign: { color: "#ffc46b", glow: "#ff8a2a", light: "#fff4dc" },
  doorway: { width: 0.92, height: 0.8, lift: 0.05, opens: "swing" },
  paintStreet({ layout: { width }, paint, random }, { street, top, unit, x }) {
    fillSky(paint, width, street, ["#0e1226", "#2a2038"]);
    const wallTop = top - unit * 0.3;
    paint.save();
    paint.translate(0, wallTop);
    paintWall(paint, random, width, street - wallTop);
    paint.restore();
    for (const side of SIDES) paintShutter(paint, x + side * unit * 1.26, street - unit * 0.72, unit * 0.36, unit * 0.44);
    paint.fillStyle = "#4a2c1a";
    paint.fillRect(0, street - unit * 0.07, width, unit * 0.07);
  },
  paintGate({ layout: { width: wide }, paint, random }, { ground, street, top, unit, width, x }) {
    const eaves = top - unit * 0.2;
    halo(paint, x, ground - unit * 0.3, unit * 1.3, LIGHT, 0.5);
    // Posts of dark wood on feet of stone.
    for (const side of SIDES) {
      const post = x + side * (width / 2 + unit * 0.06);
      fillRectangle(paint, post - unit * 0.045, eaves, unit * 0.09, street - eaves, WOOD);
      fillRectangle(paint, post - unit * 0.07, street - unit * 0.07, unit * 0.14, unit * 0.07, ["#b8a68a", "#6e604c"]);
    }
    fillRectangle(paint, x - width / 2 - unit * 0.1, top - unit * 0.14, width + unit * 0.2, unit * 0.14, WOOD);
    // The two eyes of the door watch over the house.
    for (const side of SIDES) {
      const eye = x + side * unit * 0.2;
      for (const [radius, color] of [
        [0.05, "#e0a24a"],
        [0.036, "#7a1e1e"],
        [0.015, "#f4d08a"],
      ] as const) {
        paint.fillStyle = color;
        paint.beginPath();
        paint.arc(eye, top - unit * 0.07, unit * radius, 0, FULL_TURN);
        paint.fill();
      }
    }
    fillRectangle(paint, x - width * 0.58, ground, width * 1.16, street - ground, ["#a8977c", "#6e604c"]);
    paint.save();
    paint.translate(0, eaves - unit * 0.14);
    paintTiles(paint, wide, unit * 0.14);
    paint.restore();
    paintLeavesAlong(
      paint,
      random,
      [
        [x + unit * 0.9, eaves - unit * 0.06],
        [x + unit * 1.5, eaves],
        [x + unit * 1.62, eaves + unit * 0.4],
      ],
      unit * 0.06,
      LEAVES,
      BOUGAINVILLEA,
      0.6,
    );
  },
  paintDoors(paint, door) {
    const { ground, height, top, unit, width, x } = door;
    paintBoards(paint, door, 8, ["#8a5532", "#4e2c1a"], "#26140c");
    // Carved windows in the upper third, with the light of the house behind.
    for (let board = 0; board < 8; board += 2) {
      const left = x - width / 2 + (board * width) / 8;
      fillRectangle(paint, left + unit * 0.03, top + height * 0.12, width / 4 - unit * 0.06, height * 0.3, [
        "#ffe2a6",
        "#e98f3f",
      ]);
      paint.fillStyle = "#4e2c1a";
      for (let bar = 1; bar < 4; bar += 1) {
        paint.fillRect(left + unit * 0.03, top + height * (0.12 + bar * 0.075), width / 4 - unit * 0.06, unit * 0.014);
        paint.fillRect(left + unit * 0.03 + (bar * (width / 4 - unit * 0.06)) / 4 - 1, top + height * 0.12, 2, height * 0.3);
      }
    }
    paint.fillStyle = "#2a1710";
    for (const y of [0.5, 0.93]) paint.fillRect(x - width / 2, top + (ground - top) * y, width, unit * 0.03);
    paint.strokeStyle = "#e0a24a";
    paint.lineWidth = unit * 0.014;
    for (const side of SIDES) {
      paint.beginPath();
      paint.arc(x + side * unit * 0.06, ground - height * 0.4, unit * 0.032, 0, FULL_TURN);
      paint.stroke();
    }
  },
  drawLife({ brush: { paint }, door: { top, unit, x }, drift }) {
    LANTERNS.forEach((place, index) => {
      const string = unit * (0.1 + (index % 2) * 0.07);
      paint.save();
      paint.translate(x + place * unit, top - unit * 0.2);
      paint.rotate(Math.sin(drift * 0.9 + index * 1.3) * 0.07);
      paint.fillStyle = "#2a1710";
      paint.fillRect(-1, 0, 2, string);
      paintLantern(paint, 0, string + unit * 0.075, unit * 0.066, SILKS[index % SILKS.length] ?? SILKS[0]);
      paint.restore();
    });
  },
};

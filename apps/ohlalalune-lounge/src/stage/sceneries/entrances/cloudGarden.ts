import type { Color } from "@/stage/drawing/color";
import { FULL_TURN } from "@/stage/drawing/numbers";
import { paintCloud, paintFlowerBank, paintParasol, paintSlope, paintTree } from "@/stage/sceneries/openAir";
import { fillSky, halo } from "@/stage/sceneries/pieces";
import type { Entrance } from "@/stage/sceneries/scenery";

import { paintLeavesAlong, paintPath, SIDES } from "./parts";

const CLOUD: Color = [246, 246, 244];
const SUN: Color = [255, 244, 214];
const LEAVES: readonly Color[] = [
  [62, 104, 62],
  [86, 132, 76],
  [120, 160, 96],
];
const HYDRANGEAS: readonly Color[] = [
  [158, 178, 238],
  [196, 172, 236],
  [252, 244, 250],
  [240, 178, 206],
];
const WHITE_WOOD = "#fffaf0";
const PICKETS = 5;
const PETALS = 14;

/** A white arch full of hydrangeas with a picket gate, parasols beside it, and clouds below. */
export const cloudGardenEntrance: Entrance = {
  ground: 0.75,
  sign: { color: "#fffdf2", glow: "#5d8f6a", light: "#ffffff" },
  doorway: { width: 0.72, height: 1.04, isArched: true, hasLowDoors: true, opens: "swing" },
  paintStreet({ layout: { height, width }, paint, random }, door) {
    const { street, unit, x } = door;
    fillSky(paint, width, street, ["#3f7fae", "#6fa9c8", "#a9cbd4", "#e6ddc6"]);
    halo(paint, x, street - unit * 0.7, unit * 1.6, SUN, 0.55);
    for (let cloud = 0; cloud < 6; cloud += 1)
      paintCloud(paint, random, random() * width, street * (0.5 + random() * 0.3), height * 0.42, CLOUD, 0.62);
    paintSlope(paint, random, width, street, height * 0.14, "#7fae86");
    for (let cloud = 0; cloud < 8; cloud += 1)
      paintCloud(paint, random, (cloud / 7) * width, street - height * 0.03, height * 0.3, CLOUD, 0.5);
    paintSlope(paint, random, width, street, height * 0.07, "#5b8a5a");
    paintTree(paint, random, x + unit * 1.5, street, unit * 1.3, LEAVES);
    paintParasol(paint, x - unit * 1.06, street, unit * 0.86);
    for (const seat of [-1.28, -0.86]) paintGardenChair(paint, x + unit * seat, street, unit * 0.3, seat < -1 ? 1 : -1);
    paintPath(paint, door, [232, 214, 178], 0.5);
  },
  paintGate({ layout: { width: wide }, paint, random }, { ground, street, top, unit, width, x }) {
    const edge = width / 2 + unit * 0.14;
    const bank = { base: street + 4, height: unit * 0.26 };
    paintFlowerBank(paint, random, { ...bank, from: 0, to: x - edge }, LEAVES, HYDRANGEAS);
    paintFlowerBank(paint, random, { ...bank, from: x + edge, to: wide }, LEAVES, HYDRANGEAS);
    // A lattice between two arches.
    const middle = top + width / 2;
    paint.strokeStyle = WHITE_WOOD;
    for (const margin of [0.02, 0.15]) {
      paint.lineWidth = unit * 0.028;
      const half = width / 2 + unit * margin;
      paint.beginPath();
      paint.moveTo(x - half, ground);
      paint.arc(x, middle, half, Math.PI, 0);
      paint.lineTo(x + half, ground);
      paint.stroke();
    }
    paint.lineWidth = unit * 0.014;
    paint.beginPath();
    for (const side of SIDES)
      for (let rung = 0; rung < 6; rung += 1) {
        const y = ground - (rung / 6) * (ground - middle);
        paint.moveTo(x + side * (width / 2 + unit * 0.02), y);
        paint.lineTo(x + side * (width / 2 + unit * 0.15), y - unit * 0.08);
      }
    paint.stroke();
    const arch = Array.from({ length: 15 }, (_, index) => {
      const angle = Math.PI + (index / 14) * Math.PI;
      const radius = width / 2 + unit * 0.085;
      return [x + Math.cos(angle) * radius, middle + Math.sin(angle) * radius] as const;
    });
    paintLeavesAlong(paint, random, arch, unit * 0.06, LEAVES, HYDRANGEAS, 0.5);
    for (const side of SIDES)
      paintLeavesAlong(
        paint,
        random,
        [
          [x + side * (width / 2 + unit * 0.1), middle],
          [x + side * (width / 2 + unit * 0.12), ground - unit * 0.3],
        ],
        unit * 0.045,
        LEAVES,
        HYDRANGEAS,
        0.34,
      );
  },
  paintDoors(paint, { ground, unit, width, x }) {
    const leaf = width / 2;
    for (const side of SIDES) {
      paint.fillStyle = "#e8dfcf";
      for (const y of [0.12, 0.32]) paint.fillRect(side < 0 ? x - leaf : x + 1, ground - unit * y, leaf - 1, unit * 0.034);
      paint.fillStyle = WHITE_WOOD;
      for (let picket = 0; picket < PICKETS; picket += 1) {
        const share = (picket + 0.5) / PICKETS;
        const left = x + side * leaf * share - leaf * 0.06;
        // The leaves are lowest where they meet.
        const tall = unit * (0.36 + 0.1 * share);
        paint.beginPath();
        paint.moveTo(left, ground);
        paint.lineTo(left, ground - tall);
        paint.lineTo(left + leaf * 0.06, ground - tall - unit * 0.035);
        paint.lineTo(left + leaf * 0.12, ground - tall);
        paint.lineTo(left + leaf * 0.12, ground);
        paint.fill();
      }
    }
  },
  drawLife({ brush: { paint }, door: { street, unit, x }, drift }) {
    for (let petal = 0; petal < PETALS; petal += 1) {
      const start = (petal * 0.618) % 1;
      const fall = (start + drift * (0.045 + (petal % 3) * 0.01)) % 1;
      const sway = Math.sin(drift * 0.8 + petal * 2.1) * unit * 0.09;
      const color = HYDRANGEAS[petal % HYDRANGEAS.length] ?? CLOUD;
      paint.save();
      paint.translate(
        x + (((petal * 0.381) % 1) - 0.5) * unit * 2.6 + fall * unit * 0.3 + sway,
        street - unit * 1.5 * (1 - fall),
      );
      paint.rotate(drift * 0.7 + petal);
      paint.globalAlpha = Math.min(1, (1 - fall) * 5, fall * 8) * 0.85;
      paint.fillStyle = `rgb(${color.join()})`;
      paint.beginPath();
      paint.ellipse(0, 0, unit * 0.022, unit * 0.012, 0, 0, FULL_TURN);
      paint.fill();
      paint.restore();
    }
  },
};

function paintGardenChair(paint: CanvasRenderingContext2D, x: number, ground: number, tall: number, facing: number): void {
  paint.strokeStyle = WHITE_WOOD;
  paint.lineWidth = tall * 0.07;
  paint.beginPath();
  const [back, front] = [x - facing * tall * 0.2, x + facing * tall * 0.2];
  paint.moveTo(back - facing * tall * 0.08, ground - tall);
  paint.lineTo(back, ground - tall * 0.45);
  paint.lineTo(front, ground - tall * 0.45);
  paint.lineTo(front + facing * tall * 0.04, ground);
  paint.moveTo(back, ground - tall * 0.45);
  paint.lineTo(back - facing * tall * 0.04, ground);
  paint.stroke();
}

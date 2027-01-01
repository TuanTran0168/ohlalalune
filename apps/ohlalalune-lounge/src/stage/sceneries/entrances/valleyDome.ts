import { type Color, css, WHITE } from "@/stage/drawing/color";
import { dot, paintCloud, paintFlowerBank, paintSlope, paintStreaks } from "@/stage/sceneries/openAir";
import { fillSky, halo } from "@/stage/sceneries/pieces";
import type { DoorPlace, Entrance } from "@/stage/sceneries/scenery";

import { drawBulbs, paintPath, SIDES } from "./parts";

const SKY = ["#2b2a5c", "#5f4f8f", "#b07a9e", "#f0b29a"] as const;
const CLOUDS: readonly Color[] = [
  [250, 190, 180],
  [196, 140, 190],
];
const MIST: Color = [226, 206, 232];
const BULB: Color = [255, 224, 178];
const LEAVES: readonly Color[] = [
  [58, 76, 74],
  [82, 104, 92],
];
const LAVENDER: readonly Color[] = [
  [190, 162, 236],
  [232, 214, 246],
  [255, 250, 246],
];
/** The glasshouse around the door, in heights of a usual door. */
const HOUSE = { half: 1.02, tall: 1.34 };
const RIBS = 9;
const FOLDS = 14;

const houseTop = ({ ground, unit }: DoorPlace) => ground - unit * HOUSE.tall;

/** Half of an ellipse: the front of a long arched roof. */
function traceFront(paint: CanvasRenderingContext2D, { ground, unit, x }: DoorPlace, size: number): void {
  paint.ellipse(x, ground, unit * HOUSE.half * size, unit * HOUSE.tall * size, 0, Math.PI, 0);
}

/** The front of a long clear vault on a hill, with thin white cloth instead of a door. */
export const valleyDomeEntrance: Entrance = {
  ground: 0.76,
  sign: { color: "#fff2ee", glow: "#c88ad0", light: "#ffffff" },
  doorway: { width: 0.74, height: 1, isArched: true, isOpenAir: true, opens: "curtain" },
  paintStreet({ layout: { height, width }, paint, random }, door) {
    const { street, unit, x } = door;
    fillSky(paint, width, street, SKY);
    halo(paint, x, street - unit * 0.3, unit * 1.9, [255, 200, 170], 0.55);
    paintStreaks(paint, random, width, street * 0.2, street * 0.8, 16, CLOUDS);
    paintSlope(paint, random, width, street, height * 0.24, "#8b74a8");
    paintSlope(paint, random, width, street, height * 0.17, "#6a5a92");
    for (let cloud = 0; cloud < 7; cloud += 1)
      paintCloud(paint, random, (cloud / 6) * width, street - height * 0.04, height * 0.28, MIST, 0.4);
    paintSlope(paint, random, width, street, height * 0.07, "#4a4470");
    paintPath(paint, door, [244, 228, 232], 0.5);
  },
  paintGate({ layout: { width: wide }, paint, random }, door) {
    const { ground, street, unit, width, x } = door;
    // The clear front: a little of the sky, and slim white ribs that fan out.
    paint.save();
    paint.beginPath();
    traceFront(paint, door, 1);
    paint.clip();
    const glass = paint.createLinearGradient(0, houseTop(door), 0, ground);
    glass.addColorStop(0, css(WHITE, 0.24));
    glass.addColorStop(1, css([255, 214, 190], 0.34));
    paint.fillStyle = glass;
    paint.beginPath();
    paint.rect(x - unit * 1.2, houseTop(door), unit * 2.4, unit * HOUSE.tall);
    paint.rect(x + width / 2, ground, -width, -(door.height - width / 2));
    paint.fill("evenodd");
    paint.strokeStyle = css([255, 250, 255], 0.75);
    paint.lineWidth = unit * 0.014;
    paint.beginPath();
    for (let rib = 1; rib < RIBS; rib += 1) {
      const angle = Math.PI * (1 + rib / RIBS);
      const [away, rise] = [Math.cos(angle), Math.sin(angle)];
      const inner = width / 2 + unit * 0.05;
      paint.moveTo(x + away * inner, door.top + width / 2 + rise * inner);
      paint.lineTo(x + away * unit * HOUSE.half, ground + rise * unit * HOUSE.tall);
    }
    for (const side of SIDES)
      for (const rise of [0.3, 0.6]) {
        paint.moveTo(x + side * (width / 2 + unit * 0.05), ground - unit * rise);
        paint.lineTo(x + side * unit * HOUSE.half, ground - unit * rise * 0.9);
      }
    paint.stroke();
    paint.restore();
    for (const [size, thickness, color] of [
      [1, 0.05, "#9a8cb2"],
      [1, 0.032, "#fffaff"],
      [0.93, 0.014, "#fffaffaa"],
    ] as const) {
      paint.strokeStyle = color;
      paint.lineWidth = unit * thickness;
      paint.beginPath();
      traceFront(paint, door, size);
      paint.stroke();
    }
    paint.strokeStyle = "#fffaff";
    paint.lineWidth = unit * 0.034;
    paint.beginPath();
    paint.moveTo(x - width / 2 - unit * 0.017, ground);
    paint.arc(x, door.top + width / 2, width / 2 + unit * 0.017, Math.PI, 0);
    paint.lineTo(x + width / 2 + unit * 0.017, ground);
    paint.stroke();
    const bank = { base: street + 4, height: unit * 0.24 };
    const edge = width / 2 + unit * 0.1;
    paintFlowerBank(paint, random, { ...bank, from: 0, to: x - edge }, LEAVES, LAVENDER);
    paintFlowerBank(paint, random, { ...bank, from: x + edge, to: wide }, LEAVES, LAVENDER);
    for (const side of SIDES) {
      const lamp = x + side * (width / 2 + unit * 0.2);
      halo(paint, lamp, street - unit * 0.1, unit * 0.34, BULB, 0.6);
      dot(paint, lamp, street - unit * 0.1, unit * 0.07, "#fff6e4");
    }
  },
  paintDoors(paint, { ground, height, top, width, x }) {
    // Cloth so thin that the valley shows through.
    paint.fillStyle = css([255, 250, 255], 0.62);
    paint.fillRect(x - width / 2, top, width, height);
    for (let fold = 0; fold < FOLDS; fold += 1) {
      const left = x - width / 2 + (fold / FOLDS) * width;
      const shade = paint.createLinearGradient(left, 0, left + width / FOLDS, 0);
      shade.addColorStop(0, css([150, 130, 180], 0.34));
      shade.addColorStop(0.45, css(WHITE, 0.5));
      shade.addColorStop(1, css([150, 130, 180], 0.1));
      paint.fillStyle = shade;
      paint.fillRect(left, top, width / FOLDS + 0.5, ground - top);
    }
  },
  drawLife({ brush, door, drift }) {
    const { ground, unit, x } = door;
    for (const side of SIDES)
      drawBulbs(
        brush,
        drift,
        [x + side * unit * 0.05, houseTop(door) - unit * 0.02],
        [x + side * unit * 2.2, ground - unit * 1.05],
        {
          color: BULB,
          count: 12,
          sag: unit * 0.12,
          size: unit * 0.013,
        },
      );
  },
};

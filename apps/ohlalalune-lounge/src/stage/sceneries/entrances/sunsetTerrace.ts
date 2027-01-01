import type { Color } from "@/stage/drawing/color";
import { dot, paintFlowerBank, paintMountainPine, paintSlope, paintStreaks } from "@/stage/sceneries/openAir";
import { fillRectangle, fillSky, halo } from "@/stage/sceneries/pieces";
import type { Entrance } from "@/stage/sceneries/scenery";

import { drawBulbs, paintLeavesAlong, paintPath, SIDES } from "./parts";

const SKY = ["#2c2350", "#6d3a6e", "#c85a5c", "#f39a58", "#ffd089"] as const;
const SUN: Color = [255, 214, 140];
const LAMP: Color = [255, 200, 124];
const CLOUDS: readonly Color[] = [
  [255, 158, 110],
  [240, 110, 110],
  [150, 84, 130],
];
const LEAVES: readonly Color[] = [
  [34, 62, 42],
  [52, 88, 54],
  [78, 112, 62],
];
const ROSES: readonly Color[] = [
  [255, 246, 236],
  [250, 190, 190],
  [255, 214, 170],
];
const NEEDLES: readonly [Color, Color] = [
  [28, 30, 38],
  [70, 52, 52],
];
const WOOD = ["#8a5e40", "#4a2e20"] as const;
const SLATS = 5;

/** A garden gate on a hill: old posts under climbing roses, a round board on two chains, and the valley behind. */
export const sunsetTerraceEntrance: Entrance = {
  ground: 0.75,
  sign: { color: "#ffd9a0", glow: "#ff8a4a", light: "#fff4df" },
  doorway: { width: 0.8, height: 0.98, hasLowDoors: true, opens: "swing" },
  paintStreet({ layout: { height, width }, paint, random }, door) {
    const { street, unit, x } = door;
    fillSky(paint, width, street, SKY);
    halo(paint, x + unit * 0.1, street - unit * 0.42, height * 0.5, SUN, 0.8);
    paintStreaks(paint, random, width, street * 0.2, street * 0.75, 16, CLOUDS);
    dot(paint, x + unit * 0.1, street - unit * 0.46, unit * 0.1, "#fff0c4");
    paintSlope(paint, random, width, street, height * 0.2, "#6a3c5a");
    paintSlope(paint, random, width, street, height * 0.12, "#3a2440");
    for (let house = 0; house < width * 0.16; house += 1) {
      paint.fillStyle = random() < 0.7 ? "#ffd08acc" : "#ffeccccc";
      paint.fillRect(random() * width, street - height * (0.03 + random() * 0.06), 2, 2);
    }
    paintMountainPine(paint, random, x - unit * 1.12, street, unit * 1.5, -1, NEEDLES);
    paintPath(paint, door, [214, 150, 104], 0.5);
  },
  paintGate({ layout: { width: wide }, paint, random }, { street, top, unit, width, x }) {
    const bank = { base: street + 4, height: unit * 0.3 };
    const edge = width / 2 + unit * 0.1;
    paintFlowerBank(paint, random, { ...bank, from: 0, to: x - edge }, LEAVES, ROSES);
    paintFlowerBank(paint, random, { ...bank, from: x + edge, to: wide }, LEAVES, ROSES);
    const beam = top - unit * 0.06;
    for (const side of SIDES) {
      for (const away of [0.035, 0.17]) {
        const post = x + side * (width / 2 + unit * away);
        fillRectangle(paint, post - unit * 0.032, beam, unit * 0.064, street - beam, WOOD);
      }
    }
    for (const [y, reach] of [
      [beam - unit * 0.05, 0.36],
      [beam + unit * 0.05, 0.28],
    ] as const)
      fillRectangle(paint, x - width / 2 - unit * reach, y, width + unit * reach * 2, unit * 0.055, WOOD);
    const roof = beam - unit * 0.05;
    for (const side of SIDES)
      paintLeavesAlong(
        paint,
        random,
        [
          [x + side * (width / 2 + unit * 0.16), street - unit * 0.22],
          [x + side * (width / 2 + unit * 0.13), roof + unit * 0.06],
        ],
        unit * 0.05,
        LEAVES,
        ROSES,
      );
    paintLeavesAlong(
      paint,
      random,
      [
        [x - width / 2 - unit * 0.34, roof],
        [x + width / 2 + unit * 0.34, roof],
      ],
      unit * 0.065,
      LEAVES,
      ROSES,
      0.24,
    );
  },
  paintDoors(paint, { ground, unit, width, x }) {
    // Two low leaves of slats. Whoever comes sees the valley above them.
    const tall = unit * 0.5;
    for (const side of SIDES) {
      const leaf = width / 2;
      for (let slat = 0; slat < SLATS; slat += 1) {
        const share = (slat + 0.5) / SLATS;
        const rise = Math.sin(share * Math.PI * 0.5) * unit * 0.1;
        const left = x + side * leaf * (1 - share) - leaf * 0.07;
        fillRectangle(paint, left, ground - tall - rise + unit * 0.1, leaf * 0.14, tall + rise - unit * 0.1, [
          "#a87a54",
          "#5a3a28",
        ]);
      }
      for (const share of [0.22, 0.72])
        fillRectangle(
          paint,
          side < 0 ? x - leaf : x + 2,
          ground - tall * (1 - share) + unit * 0.03,
          leaf - 2,
          unit * 0.045,
          WOOD,
        );
    }
  },
  drawLife({ brush, door: { top, unit, width, x }, drift }) {
    const { paint } = brush;
    for (const side of SIDES) {
      const post = x + side * (width / 2 + unit * 0.2);
      drawBulbs(brush, drift, [post, top - unit * 0.06], [x + side * unit * 2.1, top + unit * 0.02], {
        color: LAMP,
        count: 9,
        sag: unit * 0.1,
        size: unit * 0.014,
      });
    }
    // The board sways a little on its chains, with a lamp above it.
    paint.save();
    paint.translate(x, top + unit * 0.02);
    paint.rotate(Math.sin(drift * 0.9) * 0.02);
    paint.strokeStyle = "#2a1a14";
    paint.lineWidth = unit * 0.01;
    paint.beginPath();
    for (const side of SIDES) {
      paint.moveTo(side * unit * 0.13, 0);
      paint.lineTo(side * unit * 0.13, unit * 0.13);
    }
    paint.stroke();
    fillRectangle(paint, -unit * 0.21, unit * 0.1, unit * 0.42, unit * 0.17, ["#c99a68", "#8a5e40"]);
    paintCrescent(paint, 0, unit * 0.185, unit * 0.055);
    paint.restore();
    brush.addLight(() => brush.glow(x, top + unit * 0.06, unit * 0.5, unit * 0.34, LAMP, 0.55));
    brush.dot(x, top + unit * 0.035, unit * 0.022, "#fff0cc");
  },
};

/** The moon of the house, cut into the wood. */
export function paintCrescent(paint: CanvasRenderingContext2D, x: number, y: number, radius: number): void {
  paint.fillStyle = "#fff0cc";
  paint.beginPath();
  paint.arc(x, y, radius, 0.5, Math.PI * 2 - 0.5);
  paint.quadraticCurveTo(x - radius * 0.3, y, x + Math.cos(0.5) * radius, y + Math.sin(0.5) * radius);
  paint.fill();
}

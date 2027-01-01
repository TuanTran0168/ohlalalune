import type { Color } from "@/stage/drawing/color";
import { paintBlossom, paintPines } from "@/stage/sceneries/openAir";
import { fillRectangle, fillSky, halo, paintMoon, paintRidge, paintStars } from "@/stage/sceneries/pieces";
import type { Canvas, Entrance } from "@/stage/sceneries/scenery";

import { drawBulbs, drawFlame, paintLeavesAlong, paintPath, SIDES } from "./parts";

const SKY = ["#071318", "#12303a", "#3a5560"] as const;
const FIRE: Color = [255, 176, 96];
const BULB: Color = [255, 204, 128];
const LEAVES: readonly Color[] = [
  [40, 66, 50],
  [66, 96, 66],
  [96, 122, 84],
];
const WILD_FLOWERS: readonly Color[] = [
  [255, 246, 236],
  [246, 206, 150],
];
const TIMBER = ["#8a6446", "#4a3222"] as const;
/** Where the camp fire burns, and the cabin stands, from the middle. */
const FIRE_AT = -1.12;
const CABIN_AT = 1.34;
const SPARKS = 9;

/** Two crossed trunks with flowers on top, a path between lanterns, and a camp fire that somebody lit. */
export const pineHillEntrance: Entrance = {
  ground: 0.74,
  sign: { color: "#ffd79a", glow: "#ff9d3c", light: "#fff6e2" },
  doorway: { width: 0.82, height: 1, opens: "open" },
  paintStreet(canvas, door) {
    const {
      layout: { height, width },
      paint,
      random,
      scene,
    } = canvas;
    const { street, unit, x } = door;
    fillSky(paint, width, street, SKY);
    paintStars(paint, random, width, street * 0.5, 90);
    paintMoon(paint, scene.moon, width * 0.22, street * 0.7, Math.min(width, height) * 0.04, "#173640");
    paintRidge(paint, random, width, street, height * 0.2, "#17323a");
    paintPines(canvas, street, height * 0.5, "#0c2025");
    halo(paint, x, street - unit * 0.3, unit * 1.1, FIRE, 0.5);
    paintCabin(paint, x + unit * CABIN_AT, street, unit * 0.62);
    paintPines(canvas, street + 8, height * 0.72, "#061013", 0.34);
    halo(paint, x + unit * FIRE_AT, street, unit * 1.1, FIRE, 0.55);
    paintPath(paint, door, [120, 92, 62], 0.3);
  },
  paintGate({ paint, random }, { street, top, unit, width, x }) {
    const peak = top - unit * 0.22;
    for (const side of SIDES) {
      paint.strokeStyle = side < 0 ? TIMBER[1] : TIMBER[0];
      paint.lineWidth = unit * 0.062;
      paint.lineCap = "round";
      paint.beginPath();
      paint.moveTo(x + side * (width / 2 + unit * 0.16), street);
      paint.lineTo(x - side * unit * 0.08, peak);
      paint.stroke();
    }
    fillRectangle(paint, x - unit * 0.25, top + unit * 0.14, unit * 0.5, unit * 0.045, TIMBER);
    const at = (side: number, share: number) =>
      [x + side * (width / 2 + unit * 0.16) * (1 - share), street - (street - peak) * share * 0.94] as const;
    paintLeavesAlong(paint, random, [at(-1, 0.52), at(-1, 1), at(1, 0.78)], unit * 0.065, LEAVES, WILD_FLOWERS, 0.34);
    paintLeavesAlong(paint, random, [at(1, 0), at(1, 0.24)], unit * 0.06, LEAVES, WILD_FLOWERS, 0.34);
    for (const side of SIDES)
      for (const [away, rise] of [
        [0.56, 0],
        [0.4, 0.1],
      ] as const)
        paintLantern(paint, x + side * unit * away, street - unit * rise, unit * (0.16 - rise * 0.5));
    for (let flower = 0; flower < 16; flower += 1)
      paintBlossom(
        paint,
        x + (random() < 0.5 ? -1 : 1) * unit * (0.62 + random() * 0.36),
        street - unit * random() * 0.06,
        unit * 0.018,
        WILD_FLOWERS[flower % 2] ?? BULB,
      );
  },
  drawLife({ brush, door: { street, top, unit, width, x }, drift }) {
    const { paint } = brush;
    for (const side of SIDES)
      drawBulbs(brush, drift, [x, top - unit * 0.16], [x + side * unit * 1.9, top - unit * 0.1], {
        color: BULB,
        count: 10,
        sag: unit * 0.11,
        size: unit * 0.013,
      });
    drawBulbs(brush, drift, [x - width * 0.34, top + unit * 0.3], [x + width * 0.34, top + unit * 0.3], {
      color: BULB,
      count: 7,
      sag: unit * 0.06,
      size: unit * 0.014,
    });
    const fireX = x + unit * FIRE_AT;
    paint.fillStyle = "#1c110b";
    for (const turn of [-0.4, 0.4]) {
      paint.save();
      paint.translate(fireX, street - unit * 0.03);
      paint.rotate(turn);
      paint.fillRect(-unit * 0.17, -unit * 0.02, unit * 0.34, unit * 0.045);
      paint.restore();
    }
    drawFlame(brush, fireX, street - unit * 0.03, unit * 0.3, drift);
    for (let spark = 0; spark < SPARKS; spark += 1) {
      const rise = (spark * 0.618 + drift * 0.24) % 1;
      const away = Math.sin(drift * 1.4 + spark * 2.4) * unit * 0.1 * rise;
      paint.globalAlpha = (1 - rise) * 0.9;
      brush.dot(fireX + away, street - unit * (0.28 + rise * 0.7), unit * 0.008, "#ffc46b");
    }
    paint.globalAlpha = 1;
  },
};

function paintLantern(paint: Canvas["paint"], x: number, ground: number, size: number): void {
  halo(paint, x, ground - size * 0.5, size * 2.2, BULB, 0.55);
  paint.fillStyle = "#16100c";
  paint.fillRect(x - size * 0.34, ground - size, size * 0.68, size);
  fillRectangle(paint, x - size * 0.24, ground - size * 0.82, size * 0.48, size * 0.64, ["#fff0c8", "#f0a24c"]);
  paint.strokeStyle = "#16100c";
  paint.lineWidth = size * 0.08;
  paint.beginPath();
  paint.arc(x, ground - size, size * 0.2, Math.PI, 0);
  paint.stroke();
}

function paintCabin(paint: Canvas["paint"], x: number, ground: number, size: number): void {
  halo(paint, x, ground - size * 0.4, size * 1.4, FIRE, 0.4);
  fillRectangle(paint, x - size * 0.6, ground - size * 0.6, size * 1.2, size * 0.6, ["#4a3222", "#2c1d15"]);
  paint.fillStyle = "#1c120d";
  for (let plank = 1; plank < 7; plank += 1)
    paint.fillRect(x - size * 0.6, ground - size * 0.6 + plank * size * 0.086, size * 1.2, 1.5);
  paint.beginPath();
  paint.moveTo(x - size * 0.8, ground - size * 0.56);
  paint.lineTo(x, ground - size * 1.1);
  paint.lineTo(x + size * 0.8, ground - size * 0.56);
  paint.fill();
  for (const side of SIDES)
    fillRectangle(paint, x + side * size * 0.28 - size * 0.12, ground - size * 0.44, size * 0.24, size * 0.2, [
      "#ffd796",
      "#e08a42",
    ]);
}

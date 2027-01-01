import type { Paint } from "@/stage/drawing/brush";
import { type Color, css } from "@/stage/drawing/color";
import { fillRectangle, fillSky, halo } from "@/stage/sceneries/pieces";
import type { DoorPlace, Entrance } from "@/stage/sceneries/scenery";

import { SIDES, strokeNeon } from "./parts";

const VIOLET: Color = [150, 92, 255];
const BLUE: Color = [64, 156, 255];
const PINK: Color = [255, 96, 190];
/** From the door to the edge of the block, each one taller than the one before. */
const BARS = 6;
const WAVE_SPEED = 1.1;

/** A black block on a dark street, cut open by slanted bars of light. The doors are mirrors that slide. */
export const neonClubEntrance: Entrance = {
  ground: 0.75,
  sign: { color: "#d9c4ff", glow: "#7a4dff", light: "#ffffff" },
  doorway: { width: 0.66, height: 0.94, opens: "slide" },
  paintStreet({ layout: { width }, paint, random }, { street, unit, x }) {
    fillSky(paint, width, street, ["#05040d", "#120f26", "#1c1638"]);
    for (let block = 0; block * unit * 0.34 < width; block += 1) {
      const tall = unit * (0.5 + random() * 0.9);
      paint.fillStyle = "#0a0818";
      paint.fillRect(block * unit * 0.34, street - tall, unit * 0.32, tall);
    }
    halo(paint, x, street - unit * 0.5, unit * 1.9, VIOLET, 0.3);
  },
  paintGate({ paint }, { ground, top, unit, width, x }) {
    // The block leans outwards, so that it looks as if it was pushed up from the ground.
    const [half, high] = [unit * 0.86, top - unit * 0.24];
    const block = paint.createLinearGradient(0, high, 0, ground);
    block.addColorStop(0, "#2c2458");
    block.addColorStop(1, "#120e28");
    paint.fillStyle = block;
    paint.beginPath();
    paint.moveTo(x - half, ground);
    paint.lineTo(x - half * 1.1, high + unit * 0.12);
    paint.lineTo(x + half * 1.1, high);
    paint.lineTo(x + half, ground);
    paint.fill();
    paint.strokeStyle = "#5a4aa8";
    paint.lineWidth = 1.5;
    paint.beginPath();
    for (let seam = 1; seam < 4; seam += 1) {
      const y = high + ((ground - high) * seam) / 4;
      paint.moveTo(x - half * 1.02, y + unit * 0.03);
      paint.lineTo(x + half * 1.02, y);
    }
    paint.stroke();
    fillRectangle(paint, x - width / 2 - unit * 0.05, top - unit * 0.05, width + unit * 0.1, ground - top + unit * 0.05, [
      "#05040b",
      "#05040b",
    ]);
    strokeNeon(paint, PINK, unit * 0.02, 0.95, () => {
      paint.moveTo(x - width / 2 - unit * 0.03, ground);
      paint.lineTo(x - width / 2 - unit * 0.03, top - unit * 0.03);
      paint.lineTo(x + width / 2 + unit * 0.03, top - unit * 0.03);
      paint.lineTo(x + width / 2 + unit * 0.03, ground);
    });
    for (const side of SIDES)
      for (let bar = 0; bar < BARS; bar += 1) strokeBar(paint, barAt({ unit, width, x }, side, bar), side, unit, ground, 0.45);
  },
  paintDoors(paint, { ground, height, top, unit, width, x }) {
    for (const side of SIDES) {
      const left = side < 0 ? x - width / 2 : x;
      const mirror = paint.createLinearGradient(left, top, left + width / 2, ground);
      for (const [stop, color] of [
        [0, "#2a2358"],
        [0.4, "#6a58c8"],
        [0.55, "#3a3078"],
        [1, "#140f30"],
      ] as const)
        mirror.addColorStop(stop, color);
      paint.fillStyle = mirror;
      paint.fillRect(left, top, width / 2, height);
      paint.fillStyle = "#07060f";
      paint.fillRect(x + (side < 0 ? -2 : 0), top, 2, height);
      fillRectangle(paint, x + side * unit * 0.05 - unit * 0.012, top + height * 0.3, unit * 0.024, height * 0.4, [
        "#e6dcff",
        "#8a78e8",
      ]);
    }
  },
  drawLife({ brush, door: { ground, unit, width, x }, drift }) {
    const { paint } = brush;
    for (const side of SIDES) {
      for (let bar = 0; bar < BARS; bar += 1) {
        const shine = 0.5 + 0.5 * Math.sin(drift * WAVE_SPEED - bar * 0.7);
        const { color, foot, tall } = barAt({ unit, width, x }, side, bar);
        brush.addLight(() => brush.glow(foot, ground - tall * 0.6, unit * 0.2, tall * 0.7, color, 0.14 + 0.2 * shine));
        strokeBar(paint, { foot, tall, color }, side, unit, ground, shine);
      }
    }
    brush.addLight(() => brush.glow(x, ground, unit * 1.3, unit * 0.14, PINK, 0.34));
    paint.fillStyle = css(PINK, 0.5);
    paint.fillRect(x - width / 2, ground - 2, width, 2);
  },
};

interface Bar {
  foot: number;
  tall: number;
  color: Color;
}

const barAt = ({ unit, width, x }: Pick<DoorPlace, "unit" | "width" | "x">, side: number, bar: number): Bar => ({
  foot: x + side * (width / 2 + unit * (0.1 + bar * 0.058)),
  tall: unit * (0.52 + bar * 0.1),
  color: bar % 2 ? BLUE : VIOLET,
});

function strokeBar(paint: Paint, { color, foot, tall }: Bar, side: number, unit: number, ground: number, shine: number): void {
  strokeNeon(paint, color, unit * 0.014, shine, () => {
    paint.moveTo(foot, ground - unit * 0.04);
    paint.lineTo(foot + side * unit * 0.07, ground - tall);
  });
}

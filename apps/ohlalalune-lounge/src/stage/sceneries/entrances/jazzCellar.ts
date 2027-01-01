import { type Color, css } from "@/stage/drawing/color";
import { paintBricks } from "@/stage/sceneries/materials";
import { fillRectangle, fillSky, halo } from "@/stage/sceneries/pieces";
import type { Entrance } from "@/stage/sceneries/scenery";

import { outlineDoor, paintBoards, paintHandles, SIDES, strokeNeon } from "./parts";

const NEON: Color = [110, 168, 255];
const LAMP: Color = [255, 196, 120];
const IRON = "#07060b";
/** How far the pavement is above the door of the cellar. */
const PAVEMENT = 0.2;
const RAIL = 0.36;

/** An iron stair goes down from the pavement to a low door, and an arrow of neon tells where. */
export const jazzCellarEntrance: Entrance = {
  ground: 0.76,
  sign: { color: "#8fbcff", glow: "#3f78ff", light: "#f0f6ff" },
  doorway: { width: 0.54, height: 0.78, lift: 0.12, isArched: true, opens: "swing" },
  paintStreet({ layout: { width }, paint, random }, { street, unit, x }) {
    paintBricks(paint, random, width, street);
    fillSky(paint, width, street, ["#06060ce8", "#06060c70"]);
    // Posters of evenings long ago.
    for (const [offset, turn, colors] of [
      [-1.34, -0.03, ["#c9a46a", "#8a5a38"]],
      [-1.02, 0.02, ["#7f95b8", "#3c4a68"]],
      [1.16, 0.03, ["#b86a5a", "#6a2f30"]],
    ] as const) {
      paint.save();
      paint.translate(x + offset * unit, street - unit * 0.78);
      paint.rotate(turn);
      fillRectangle(paint, -unit * 0.12, -unit * 0.17, unit * 0.24, unit * 0.34, colors);
      paint.fillStyle = "#140c12aa";
      paint.beginPath();
      paint.arc(0, -unit * 0.05, unit * 0.055, 0, Math.PI * 2);
      paint.fill();
      for (let line = 0; line < 3; line += 1)
        paint.fillRect(-unit * 0.08, unit * (0.05 + line * 0.035), unit * 0.16, unit * 0.012);
      paint.restore();
    }
  },
  paintGate({ layout, paint }, door) {
    const { ground, street, top, unit, width, x } = door;
    outlineDoor(paint, door, true, unit * 0.1);
    paint.fillStyle = "#3a2a30";
    paint.fill();
    // Stones of the arch.
    paint.strokeStyle = "#1a1016";
    paint.lineWidth = 2;
    paint.beginPath();
    for (let stone = 0; stone <= 8; stone += 1) {
      const angle = Math.PI + (stone / 8) * Math.PI;
      for (const radius of [width / 2, width / 2 + unit * 0.1]) {
        const point = [x + Math.cos(angle) * radius, top + width / 2 + Math.sin(angle) * radius] as const;
        if (radius === width / 2) paint.moveTo(...point);
        else paint.lineTo(...point);
      }
    }
    paint.stroke();
    halo(paint, x, top - unit * 0.05, unit * 0.9, LAMP, 0.35);
    // The pit of the stair, and the pavement around it.
    const pit = width * 0.82;
    fillRectangle(paint, x - pit, ground, pit * 2, street - ground, ["#2c2530", "#0d0a12"]);
    const steps = 4;
    for (let step = 0; step < steps; step += 1) {
      paint.fillStyle = css([120 - step * 20, 92 - step * 16, 84 - step * 12]);
      const y = ground + ((step + 0.3) * (street - ground)) / steps;
      paint.fillRect(x - width * (0.5 + step * 0.06), y, width * (1 + step * 0.12), 2.5);
    }
    for (const side of SIDES) {
      const from = side < 0 ? 0 : x + pit;
      const length = side < 0 ? x - pit : layout.width - x - pit;
      fillRectangle(paint, from, street - unit * PAVEMENT * 0.55, length, unit * PAVEMENT * 0.55, ["#4a4450", "#231f29"]);
      paintRail(paint, x + side * width * 0.56, x + side * unit * 1.02, street, unit);
    }
  },
  paintDoors(paint, door) {
    const { height, top, unit, width, x } = door;
    paintBoards(paint, door, 6, ["#3a2c4a", "#1d1628"], "#0c0912");
    // A round window in each leaf.
    for (const side of SIDES) {
      halo(paint, x + side * width * 0.25, top + height * 0.42, unit * 0.16, LAMP, 0.7);
      paint.fillStyle = "#ffdda6";
      paint.beginPath();
      paint.arc(x + side * width * 0.25, top + height * 0.42, unit * 0.065, 0, Math.PI * 2);
      paint.fill();
      paint.strokeStyle = "#c98a4e";
      paint.lineWidth = unit * 0.016;
      paint.stroke();
    }
    paintHandles(paint, door, "#c98a4e");
  },
  drawLife({ brush, door: { top, unit, width, x }, drift }) {
    // Old tubes never shine quite evenly.
    const shine = 0.88 + 0.08 * Math.sin(drift * 2.3) + 0.04 * Math.sin(drift * 11);
    const [fromX, fromY] = [x + width * 0.5 + unit * 0.52, top - unit * 0.16];
    const [tipX, tipY] = [x + width * 0.5 + unit * 0.2, top + unit * 0.3];
    brush.addLight(() => brush.glow(tipX + unit * 0.1, tipY - unit * 0.2, unit * 0.7, unit * 0.7, NEON, 0.4 * shine));
    strokeNeon(brush.paint, NEON, unit * 0.022, shine, () => {
      brush.paint.moveTo(fromX, fromY);
      brush.paint.quadraticCurveTo(tipX + unit * 0.36, tipY - unit * 0.06, tipX, tipY);
      brush.paint.moveTo(tipX + unit * 0.13, tipY - unit * 0.1);
      brush.paint.lineTo(tipX, tipY);
      brush.paint.lineTo(tipX + unit * 0.13, tipY + unit * 0.09);
    });
    strokeNeon(brush.paint, [255, 120, 170], unit * 0.02, 1.9 - shine, () =>
      paintNote(brush.paint, x - width * 0.5 - unit * 0.34, top + unit * 0.1, unit * 0.3),
    );
  },
};

function paintNote(paint: CanvasRenderingContext2D, x: number, y: number, size: number): void {
  paint.ellipse(x - size * 0.2, y + size * 0.42, size * 0.2, size * 0.15, -0.3, 0, Math.PI * 2);
  paint.moveTo(x, y + size * 0.38);
  paint.lineTo(x, y - size * 0.5);
  paint.quadraticCurveTo(x + size * 0.1, y - size * 0.2, x + size * 0.34, y - size * 0.14);
}

function paintRail(paint: CanvasRenderingContext2D, from: number, to: number, street: number, unit: number): void {
  const [top, bars] = [street - unit * RAIL, 7];
  paint.fillStyle = IRON;
  paint.fillRect(Math.min(from, to), top, Math.abs(to - from), unit * 0.026);
  paint.fillRect(Math.min(from, to), top + unit * 0.07, Math.abs(to - from), unit * 0.012);
  for (let bar = 0; bar <= bars; bar += 1)
    paint.fillRect(from + ((to - from) * bar) / bars - unit * 0.007, top, unit * 0.014, unit * RAIL);
  paint.beginPath();
  paint.arc(from, top - unit * 0.02, unit * 0.034, 0, Math.PI * 2);
  paint.fill();
}

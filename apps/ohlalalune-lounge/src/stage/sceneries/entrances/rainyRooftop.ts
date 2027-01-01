import { type Color, css } from "@/stage/drawing/color";
import { paintTowers, TOWN_LIGHTS } from "@/stage/sceneries/materials";
import { fillRectangle, fillSky, halo } from "@/stage/sceneries/pieces";
import type { Entrance } from "@/stage/sceneries/scenery";

import { SIDES, strokeNeon } from "./parts";

const SKY = ["#0a0c1c", "#1d1c3a", "#4a2f52"] as const;
const PINK: Color = [255, 110, 176];
const CABIN_LIGHT: Color = [255, 220, 176];
const DROPS = 70;
const DRIPS = 11;
/** How far the roof reaches beyond the lift. */
const ROOF = 0.72;

/** The lift stops on the roof. Rain drums on the sheet of iron above its steel doors. */
export const rainyRooftopEntrance: Entrance = {
  ground: 0.75,
  sign: { color: "#ff8fc0", glow: "#ff3f94", light: "#fff0f7" },
  doorway: { width: 0.58, height: 0.86, opens: "slide" },
  paintStreet({ layout: { height, width }, paint, random }, { street, unit, x }) {
    fillSky(paint, width, street, SKY);
    halo(paint, x, street, unit * 2.2, [255, 120, 150], 0.3);
    paintTowers(paint, random, width, street, height * 0.44, "#1c1a35", TOWN_LIGHTS);
    paintTowers(paint, random, width, street, height * 0.24, "#100f22", TOWN_LIGHTS);
    fillRectangle(paint, 0, street - unit * 0.1, width, unit * 0.1, ["#2b2842", "#14121f"]);
    // A water tank on legs, as on every roof of the city.
    const tank = x - unit * 1.36;
    fillRectangle(paint, tank - unit * 0.2, street - unit * 0.94, unit * 0.4, unit * 0.44, ["#6c7488", "#343848"]);
    paint.fillStyle = "#2a2c3a";
    for (const leg of [-0.17, 0.14]) paint.fillRect(tank + unit * leg, street - unit * 0.5, unit * 0.03, unit * 0.42);
  },
  paintGate({ paint }, { street, top, unit, width, x }) {
    const half = unit * 0.58;
    const roof = top - unit * 0.3;
    fillRectangle(paint, x - half, roof, half * 2, street - roof, ["#4a4666", "#242138"]);
    paint.fillStyle = "#1a182b66";
    for (let seam = 1; seam < 6; seam += 1) paint.fillRect(x - half, roof + ((street - roof) * seam) / 6, half * 2, 2);
    fillRectangle(paint, x - width / 2 - unit * 0.045, top - unit * 0.045, width + unit * 0.09, street - top + unit * 0.045, [
      "#9aa2b8",
      "#555c72",
    ]);
    // The floors, with an arrow up.
    fillRectangle(paint, x - unit * 0.13, top - unit * 0.17, unit * 0.26, unit * 0.09, ["#0c0b16", "#0c0b16"]);
    // A panel with one button.
    fillRectangle(paint, x + width / 2 + unit * 0.1, street - unit * 0.52, unit * 0.07, unit * 0.14, ["#aab2c6", "#6a7086"]);
    halo(paint, x + width / 2 + unit * 0.135, street - unit * 0.45, unit * 0.07, [255, 196, 96], 0.9);
    halo(paint, x, top + unit * 0.2, unit * 0.9, CABIN_LIGHT, 0.3);
    // Corrugated iron, one wave next to the other.
    const waves = 16;
    for (let wave = 0; wave < waves; wave += 1) {
      const left = x - unit * ROOF + (wave * unit * ROOF * 2) / waves;
      fillRectangle(
        paint,
        left,
        roof - unit * 0.07,
        (unit * ROOF * 2) / waves + 1,
        unit * 0.09,
        wave % 2 ? ["#7a7498", "#3c3856"] : ["#5a5578", "#2c2942"],
      );
    }
  },
  paintDoors(paint, { height, top, width, x }) {
    for (const side of SIDES) {
      const left = side < 0 ? x - width / 2 : x;
      const steel = paint.createLinearGradient(left, 0, left + width / 2, 0);
      for (const [stop, color] of [
        [0, "#7c849c"],
        [0.3, "#c9cfde"],
        [0.55, "#8a92aa"],
        [1, "#636a82"],
      ] as const)
        steel.addColorStop(stop, color);
      paint.fillStyle = steel;
      paint.fillRect(left, top, width / 2, height);
      fillRectangle(paint, left, top + height * 0.62, width / 2, height * 0.38, ["#ff6eb022", "#ff6eb000"]);
      paint.fillStyle = "#3a3f52";
      paint.fillRect(side < 0 ? x - 1.5 : x, top, 1.5, height);
    }
  },
  drawLife({ brush, door: { street, top, unit, x }, drift }) {
    const { paint } = brush;
    const roof = top - unit * 0.28;
    strokeNeon(paint, [255, 170, 90], unit * 0.012, 0.75 + 0.25 * Math.sin(drift * 1.6), () => {
      paint.moveTo(x - unit * 0.035, top - unit * 0.11);
      paint.lineTo(x, top - unit * 0.145);
      paint.lineTo(x + unit * 0.035, top - unit * 0.11);
    });
    paintUmbrella(paint, x + unit * 1.16, street - unit * 0.72, unit * 0.27, 0.9 + 0.1 * Math.sin(drift * 2));
    brush.addLight(() => brush.glow(x + unit * 1.16, street - unit * 0.72, unit * 0.7, unit * 0.6, PINK, 0.34));
    paint.strokeStyle = css([196, 210, 240], 0.3);
    paint.lineWidth = 1.2;
    paint.beginPath();
    for (let drop = 0; drop < DROPS; drop += 1) {
      const column = ((drop * 0.618) % 1) * 2 - 1;
      const fall = (drop * 0.381 + drift * (1.1 + (drop % 5) * 0.08)) % 1;
      const [dropX, dropY] = [x + column * unit * 2.4, fall * street];
      // It is dry under the roof.
      if (Math.abs(dropX - x) < unit * ROOF && dropY > roof - unit * 0.08) continue;
      paint.moveTo(dropX, dropY);
      paint.lineTo(dropX - unit * 0.012, dropY + unit * 0.08);
    }
    for (let drip = 0; drip < DRIPS; drip += 1) {
      const fall = (drip * 0.47 + drift * 0.9) % 1;
      const dripX = x - unit * ROOF + ((drip + 0.5) / DRIPS) * unit * ROOF * 2;
      paint.moveTo(dripX, roof + fall ** 2 * (street - roof));
      paint.lineTo(dripX, roof + fall ** 2 * (street - roof) + unit * 0.035);
    }
    paint.stroke();
  },
};

function paintUmbrella(paint: CanvasRenderingContext2D, x: number, y: number, size: number, shine: number): void {
  strokeNeon(paint, PINK, size * 0.075, shine, () => {
    paint.arc(x, y, size, Math.PI, 0);
    for (let rib = 2; rib >= -1; rib -= 1) paint.arc(x + size * (rib - 0.5) * 0.5, y, size * 0.25, 0, Math.PI, true);
  });
  strokeNeon(paint, [120, 200, 255], size * 0.075, shine, () => {
    paint.moveTo(x, y - size);
    paint.lineTo(x, y + size * 0.72);
    paint.arc(x - size * 0.14, y + size * 0.72, size * 0.14, 0, Math.PI);
  });
}

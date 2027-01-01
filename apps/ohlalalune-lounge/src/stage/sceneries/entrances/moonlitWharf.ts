import type { Paint } from "@/stage/drawing/brush";
import type { Color } from "@/stage/drawing/color";
import { fillRectangle, fillSky, halo, paintLantern, paintMoon, paintRidge, paintStars } from "@/stage/sceneries/pieces";
import type { Entrance } from "@/stage/sceneries/scenery";

import { SIDES } from "./parts";

const SKY = ["#060c22", "#122247", "#2c4468"] as const;
const SILK = ["#fff0c2", "#f2a65a", "#8a4a2c"] as const;
const LAMP: Color = [255, 206, 140];
const BAMBOO = ["#c9a468", "#7a5c34"] as const;
/** Where the river ends and the sky begins, above the street. */
const HORIZON = 0.46;
const GLINTS = 16;

/** A gate of bamboo where the jetty begins. A boat with a light in its window waits at the other end. */
export const moonlitWharfEntrance: Entrance = {
  ground: 0.75,
  sign: { color: "#ffe2a8", glow: "#ffb74f", light: "#fffaf0" },
  doorway: { width: 0.84, height: 1.04, opens: "open" },
  paintStreet({ layout: { height, width }, paint, random, scene }, { street, unit, x }) {
    const horizon = street - unit * HORIZON;
    fillSky(paint, width, horizon, SKY);
    paintStars(paint, random, width, horizon * 0.8, 140);
    paintMoon(paint, scene.moon, x + unit * 1.24, horizon * 0.85, Math.min(width, height) * 0.045, "#1a2c50");
    paintRidge(paint, random, width, horizon + 1, height * 0.1, "#0b1730");
    fillRectangle(paint, 0, horizon, width, street - horizon, ["#24395c", "#0a1224"]);
    paintBoat(paint, x, horizon + unit * 0.12, unit * 0.32);
    // Planks get wider towards the guest.
    const planks = 9;
    const [far, near] = [horizon + unit * 0.12, street];
    for (let plank = 0; plank < planks; plank += 1) {
      const [from, to] = [(plank / planks) ** 1.5, ((plank + 1) / planks) ** 1.5];
      const halfAt = (share: number) => unit * (0.12 + share * 0.34);
      const [upper, lower] = [far + (near - far) * from, far + (near - far) * to];
      paint.fillStyle = plank % 2 ? "#6a4a32" : "#7c583c";
      paint.beginPath();
      paint.moveTo(x - halfAt(from), upper);
      paint.lineTo(x + halfAt(from), upper);
      paint.lineTo(x + halfAt(to), lower - 1.5);
      paint.lineTo(x - halfAt(to), lower - 1.5);
      paint.fill();
    }
    for (const side of SIDES)
      for (const [share, size] of [
        [0.1, 0.022],
        [0.4, 0.036],
      ] as const) {
        const [postX, postY] = [x + side * unit * (0.14 + share * 0.34), far + (near - far) * share];
        paint.fillStyle = "#241811";
        paint.fillRect(postX - unit * size * 0.14, postY - unit * size * 5, unit * size * 0.28, unit * size * 5);
        paintLantern(paint, postX, postY - unit * size * 5, unit * size, SILK);
      }
  },
  paintGate({ paint }, { street, top, unit, width, x }) {
    halo(paint, x, top + unit * 0.1, unit * 1.1, LAMP, 0.28);
    const pole = (fromX: number, fromY: number, toX: number, toY: number, thick: number) =>
      paintBamboo(paint, fromX, fromY, toX, toY, unit * thick);
    for (const side of SIDES) {
      const foot = x + side * (width / 2 + unit * 0.05);
      pole(foot + side * unit * 0.1, street, foot + side * unit * 0.05, top - unit * 0.12, 0.034);
      pole(foot, street, foot, top - unit * 0.2, 0.05);
    }
    // Two cross poles, the upper one with its ends raised like the roof of a communal house.
    const reach = width / 2 + unit * 0.26;
    pole(x - reach * 0.94, top + unit * 0.02, x + reach * 0.94, top + unit * 0.02, 0.036);
    paint.fillStyle = "#a8875a";
    paint.beginPath();
    paint.moveTo(x - reach * 1.16, top - unit * 0.24);
    paint.quadraticCurveTo(x, top + unit * 0.02, x + reach * 1.16, top - unit * 0.24);
    paint.lineTo(x + reach, top - unit * 0.06);
    paint.quadraticCurveTo(x, top + unit * 0.06, x - reach, top - unit * 0.06);
    paint.fill();
    // Thatch hangs from it, and a fishing net dries on one side.
    paint.strokeStyle = "#6a5030";
    paint.lineWidth = unit * 0.01;
    paint.beginPath();
    for (let straw = 0; straw <= 60; straw += 1) {
      const share = straw / 60;
      const strawX = x - reach + share * reach * 2;
      const y = top - unit * 0.06 + unit * 0.24 * share * (1 - share);
      paint.moveTo(strawX, y - unit * 0.02);
      paint.lineTo(strawX + ((straw % 3) - 1) * unit * 0.008, y + unit * (0.05 + (straw % 4) * 0.008));
    }
    paint.stroke();
    paintNet(paint, x + width / 2 + unit * 0.1, top + unit * 0.06, unit * 0.5, unit * 0.62);
    for (const side of SIDES) paintLantern(paint, x + side * (width / 2 - unit * 0.05), top + unit * 0.2, unit * 0.072, SILK);
  },
  drawLife({ brush, door: { street, unit, x }, drift }) {
    const horizon = street - unit * HORIZON;
    brush.addLight(() => {
      for (let glint = 0; glint < GLINTS; glint += 1) {
        const share = (glint + 0.5) / GLINTS;
        const sway = Math.sin(drift * 1.1 + glint * 1.3) * unit * (0.01 + share * 0.05);
        const shine = 0.3 + 0.2 * Math.sin(drift * 0.9 + glint * 2);
        brush.glow(
          x + unit * 1.24 + sway,
          horizon + share * (street - horizon),
          unit * (0.05 + share * 0.14),
          unit * 0.008,
          [220, 226, 240],
          shine,
        );
      }
      const breath = 0.45 + 0.08 * Math.sin(drift * 1.7);
      brush.glow(x, horizon + unit * 0.04, unit * 0.5, unit * 0.3, LAMP, breath);
    });
  },
};

function paintBamboo(paint: Paint, fromX: number, fromY: number, toX: number, toY: number, thick: number): void {
  const length = Math.hypot(toX - fromX, toY - fromY);
  paint.save();
  paint.translate(fromX, fromY);
  paint.rotate(Math.atan2(toY - fromY, toX - fromX));
  fillRectangle(paint, 0, -thick / 2, length, thick, BAMBOO);
  paint.fillStyle = "#4a3820";
  const joints = Math.max(2, Math.round(length / (thick * 5)));
  for (let joint = 1; joint < joints; joint += 1)
    paint.fillRect((joint / joints) * length, -thick * 0.58, thick * 0.12, thick * 1.16);
  paint.restore();
}

function paintNet(paint: Paint, x: number, y: number, width: number, height: number): void {
  paint.strokeStyle = "#c9b48a55";
  paint.lineWidth = 1;
  paint.beginPath();
  const lines = 7;
  for (let line = 0; line <= lines; line += 1) {
    const share = line / lines;
    paint.moveTo(x + share * width, y + share * height * 0.1);
    paint.quadraticCurveTo(x + share * width * 0.6, y + height * 0.5, x + share * width * 0.72, y + height * (1 - share * 0.5));
    paint.moveTo(x, y + share * height);
    paint.quadraticCurveTo(
      x + width * 0.4,
      y + height * (share * 0.9 + 0.1),
      x + width * (1 - share * 0.28),
      y + height * (0.1 + share * 0.4),
    );
  }
  paint.stroke();
}

function paintBoat(paint: Paint, x: number, waterline: number, size: number): void {
  paint.fillStyle = "#1c120e";
  paint.beginPath();
  paint.moveTo(x - size, waterline - size * 0.16);
  paint.quadraticCurveTo(x, waterline + size * 0.14, x + size, waterline - size * 0.16);
  paint.lineTo(x + size * 0.7, waterline + size * 0.08);
  paint.lineTo(x - size * 0.7, waterline + size * 0.08);
  paint.fill();
  fillRectangle(paint, x - size * 0.42, waterline - size * 0.36, size * 0.84, size * 0.36, ["#ffd59a", "#d07a3c"]);
  paint.fillStyle = "#33211a";
  paint.beginPath();
  paint.moveTo(x - size * 0.56, waterline - size * 0.34);
  paint.quadraticCurveTo(x, waterline - size * 0.74, x + size * 0.56, waterline - size * 0.34);
  paint.fill();
  for (const post of [-0.42, -0.14, 0.12, 0.4])
    paint.fillRect(x + size * post, waterline - size * 0.36, size * 0.03, size * 0.36);
}

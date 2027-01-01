/** Clouds, slopes, bushes and flowers for the places under the open sky. */
import type { Paint } from "@/stage/drawing/brush";
import { type Color, css } from "@/stage/drawing/color";
import { FULL_TURN } from "@/stage/drawing/numbers";
import type { Random } from "@/stage/drawing/random";

import { paintPine } from "./pieces";
import type { Canvas } from "./scenery";

/** A heap of soft balls, flat at the bottom. */
export function paintCloud(
  paint: Paint,
  random: Random,
  x: number,
  base: number,
  width: number,
  color: Color,
  alpha: number,
): void {
  const puffs = 9;
  for (let puff = 0; puff < puffs; puff += 1) {
    const share = puff / (puffs - 1);
    const middle = 1 - Math.abs(share * 2 - 1);
    const radius = width * (0.09 + middle * 0.1 + random() * 0.04);
    const puffX = x + (share - 0.5) * width;
    const puffY = base - radius * (0.35 + middle * 0.6);
    const light = paint.createRadialGradient(puffX, puffY - radius * 0.3, radius * 0.1, puffX, puffY, radius);
    light.addColorStop(0, css(color, alpha));
    light.addColorStop(0.55, css(color, alpha * 0.75));
    light.addColorStop(1, css(color, 0));
    paint.fillStyle = light;
    paint.fillRect(puffX - radius, puffY - radius, radius * 2, radius * 2);
  }
}

/** Thin clouds lit from below by a low sun. */
export function paintStreaks(
  paint: Paint,
  random: Random,
  width: number,
  from: number,
  to: number,
  count: number,
  colors: readonly Color[],
): void {
  for (let index = 0; index < count; index += 1) {
    const color = colors[index % colors.length];
    if (!color) return;
    const length = width * (0.12 + random() * 0.26);
    const height = (to - from) * (0.02 + random() * 0.05);
    const [x, y] = [random() * width, from + random() * (to - from)];
    paint.save();
    paint.translate(x, y);
    paint.scale(length, height);
    const streak = paint.createRadialGradient(0, 0, 0, 0, 0, 1);
    streak.addColorStop(0, css(color, 0.5));
    streak.addColorStop(1, css(color, 0));
    paint.fillStyle = streak;
    paint.fillRect(-1, -1, 2, 2);
    paint.restore();
  }
}

/** A smooth hill whose top wanders between `base - rise` and `base - rise / 2`. */
export function paintSlope(
  paint: Paint,
  random: Random,
  width: number,
  base: number,
  rise: number,
  fill: string | CanvasGradient,
): void {
  const waves = 5;
  const heights = Array.from({ length: waves + 2 }, () => base - rise * (0.5 + random() * 0.5));
  paint.fillStyle = fill;
  paint.beginPath();
  paint.moveTo(0, base);
  paint.lineTo(0, heights[0] ?? base);
  for (let wave = 0; wave < waves; wave += 1) {
    const x = (wave / (waves - 1)) * width;
    const next = ((wave + 1) / (waves - 1)) * width;
    const [here, there] = [heights[wave] ?? base, heights[wave + 1] ?? base];
    paint.bezierCurveTo((x + next) / 2, here, (x + next) / 2, there, next, there);
  }
  paint.lineTo(width, base);
  paint.closePath();
  paint.fill();
}

/** Leaves in clumps with round flowers on top. */
export function paintFlowerBank(
  paint: Paint,
  random: Random,
  { base, from, height, to }: { from: number; to: number; base: number; height: number },
  leaves: readonly Color[],
  petals: readonly Color[],
): void {
  const clumps = Math.ceil(((to - from) / height) * 2.6);
  for (let layer = 0; layer < 2; layer += 1) {
    for (let index = 0; index <= clumps; index += 1) {
      const color = leaves[Math.floor(random() * leaves.length)];
      if (!color) return;
      const radius = height * (0.3 + random() * 0.25);
      dot(
        paint,
        from + (index / clumps) * (to - from) + (random() - 0.5) * height * 0.3,
        base - height * (0.5 - layer * 0.3) + random() * height * 0.1,
        radius,
        css(color),
      );
    }
  }
  const flowers = Math.ceil(((to - from) / height) * 5);
  for (let index = 0; index < flowers; index += 1) {
    const color = petals[Math.floor(random() * petals.length)];
    if (!color) return;
    const [x, y] = [from + random() * (to - from), base - height * (0.1 + random() * 0.75)];
    paintBlossom(paint, x, y, height * (0.07 + random() * 0.06), color);
  }
}

export function paintBlossom(paint: Paint, x: number, y: number, size: number, color: Color): void {
  const petals = 5;
  paint.fillStyle = css(color, 0.92);
  paint.beginPath();
  for (let petal = 0; petal < petals; petal += 1) {
    const angle = (petal / petals) * FULL_TURN;
    const [petalX, petalY] = [x + Math.cos(angle) * size * 0.6, y + Math.sin(angle) * size * 0.6];
    paint.moveTo(petalX + size * 0.6, petalY);
    paint.arc(petalX, petalY, size * 0.6, 0, FULL_TURN);
  }
  paint.fill();
  dot(paint, x, y, size * 0.32, "#f2c35c");
}

/** A round tree in full leaf. */
export function paintTree(paint: Paint, random: Random, x: number, base: number, height: number, leaves: readonly Color[]): void {
  paint.fillStyle = "#2a1c18";
  paint.beginPath();
  paint.moveTo(x - height * 0.035, base);
  paint.quadraticCurveTo(x - height * 0.012, base - height * 0.3, x - height * 0.02, base - height * 0.6);
  paint.lineTo(x + height * 0.02, base - height * 0.6);
  paint.quadraticCurveTo(x + height * 0.012, base - height * 0.3, x + height * 0.035, base);
  paint.fill();
  for (let ball = 0; ball < 26; ball += 1) {
    const color = leaves[Math.min(leaves.length - 1, Math.floor((ball / 26) * leaves.length))];
    if (!color) return;
    const angle = random() * FULL_TURN;
    const distance = Math.sqrt(random()) * height * 0.24;
    dot(
      paint,
      x + Math.cos(angle) * distance * 1.15,
      base - height * 0.7 + Math.sin(angle) * distance,
      height * (0.07 + random() * 0.07),
      css(color, 0.95),
    );
  }
}

/** A mountain pine: a bare trunk and flat, wide clouds of needles. */
export function paintMountainPine(
  paint: Paint,
  random: Random,
  x: number,
  base: number,
  height: number,
  lean: number,
  needles: readonly [Color, Color],
): void {
  const top = { x: x + lean * height * 0.2, y: base - height };
  paint.strokeStyle = "#3a2a20";
  paint.lineCap = "round";
  for (const [from, width] of [
    [0, 0.045],
    [0.4, 0.03],
  ] as const) {
    paint.lineWidth = height * width;
    paint.beginPath();
    paint.moveTo(x + lean * height * 0.2 * from * from, base - height * from);
    paint.quadraticCurveTo(x + lean * height * 0.02, base - height * 0.6, top.x, top.y + height * 0.08);
    paint.stroke();
  }
  for (const [share, side, reach] of [
    [0.5, 1, 0.2],
    [0.62, -1, 0.26],
    [0.74, 1, 0.24],
    [0.86, -1, 0.18],
    [0.97, 0, 0.17],
  ] as const) {
    const [branchX, branchY] = [x + lean * height * 0.2 * share * share + side * height * reach * 0.55, base - height * share];
    for (let tuft = 0; tuft < 12; tuft += 1) {
      const isLit = tuft > 6;
      const [offsetX, offsetY] = [(random() - 0.5) * height * reach * 1.3, (random() - 0.5) * height * 0.05];
      paint.fillStyle = css(needles[isLit ? 1 : 0], isLit ? 0.75 : 1);
      paint.beginPath();
      paint.ellipse(
        branchX + offsetX,
        branchY + offsetY - (isLit ? height * 0.018 : 0),
        height * 0.055,
        height * 0.026,
        0,
        0,
        FULL_TURN,
      );
      paint.fill();
    }
  }
}

/** Beams overgrown with leaves, for the lamps to hang from. */
export function paintPergola(
  paint: Paint,
  random: Random,
  width: number,
  height: number,
  wood: readonly [string, string],
  leaves: readonly Color[],
): void {
  const beam = Math.max(9, height * 0.34);
  const spacing = Math.max(46, height * 1.6);
  for (let x = spacing * 0.3; x < width; x += spacing) {
    paint.fillStyle = wood[1];
    paint.fillRect(x, 0, beam * 0.7, height * 0.86);
  }
  const grain = paint.createLinearGradient(0, height * 0.3, 0, height * 0.3 + beam);
  grain.addColorStop(0, wood[0]);
  grain.addColorStop(1, wood[1]);
  paint.fillStyle = grain;
  paint.fillRect(0, height * 0.3, width, beam);
  const clumps = Math.ceil(width / (height * 0.34));
  for (let clump = 0; clump < clumps; clump += 1) {
    const color = leaves[Math.floor(random() * leaves.length)];
    if (!color) return;
    // Thicker towards the corners.
    const share = clump / clumps;
    const reach = 0.14 + Math.abs(share * 2 - 1) ** 2 * 0.3;
    const [x, y] = [share * width, height * (0.1 + random() * 0.35)];
    dot(paint, x, y, height * reach * (0.7 + random() * 0.6), css(color, 0.96));
    if (random() < 0.3) {
      const length = height * reach * (1 + random() * 1.6);
      paint.strokeStyle = css(color);
      paint.lineWidth = 2;
      paint.beginPath();
      paint.moveTo(x, y);
      paint.quadraticCurveTo(x + 6, y + length * 0.6, x, y + length);
      paint.stroke();
      for (let leaf = 1; leaf <= 4; leaf += 1) dot(paint, x + (leaf % 2 ? 4 : -4), y + (length * leaf) / 4, 3.4, css(color));
    }
  }
}

export function dot(paint: Paint, x: number, y: number, radius: number, fill: string): void {
  paint.fillStyle = fill;
  paint.beginPath();
  paint.arc(x, y, radius, 0, FULL_TURN);
  paint.fill();
}

export function paintParasol(paint: Paint, x: number, base: number, height: number): void {
  const half = height * 0.42;
  const top = base - height;
  paint.fillStyle = "#c9a878";
  paint.fillRect(x - 3, top, 6, height);
  const panels = 6;
  for (let panel = 0; panel < panels; panel += 1) {
    const [from, to] = [panel / panels, (panel + 1) / panels].map((share) => x - half + share * half * 2) as [number, number];
    paint.fillStyle = panel % 2 ? "#f1e8d8" : "#fffaf0";
    paint.beginPath();
    paint.moveTo(x, top);
    paint.quadraticCurveTo((x + from) / 2 - (x - from) * 0.1, top + height * 0.06, from, top + height * 0.24);
    paint.quadraticCurveTo((from + to) / 2, top + height * 0.29, to, top + height * 0.24);
    paint.quadraticCurveTo((x + to) / 2 + (to - x) * 0.1, top + height * 0.06, x, top);
    paint.fill();
  }
  dot(paint, x, top, 4, "#c9a878");
}

/** `clearing` keeps a share of the width in the middle free of trees. */
export function paintPines(
  { layout: { centerX, width }, paint, random }: Canvas,
  base: number,
  tall: number,
  color: string,
  clearing = 0,
): void {
  const count = Math.ceil(width / (tall * 0.17));
  for (let index = 0; index <= count; index += 1) {
    const x = ((index + (random() - 0.5) * 0.8) / count) * width;
    const height = tall * (0.65 + random() * 0.35);
    if (Math.abs(x - centerX) > width * clearing) paintPine(paint, x, base, height, color);
  }
}

import type { Paint } from "@/stage/drawing/brush";
import type { Color } from "@/stage/drawing/color";
import { FULL_TURN } from "@/stage/drawing/numbers";
import type { Random } from "@/stage/drawing/random";
import { paintLantern } from "@/stage/sceneries/pieces";

import { drawFalling, paintBlossom, paintBranch, scaleOf } from "./pieces";
import type { Bulb, SeasonArt } from "./season";

interface Bloom {
  petals: readonly string[];
  heart: string;
}

/** Peach from the north and apricot from the south stand on one stage. */
const PEACH: Bloom = { petals: ["#ff9fb8", "#ff7f9f", "#ffc1cf"], heart: "#b3203f" };
const APRICOT: Bloom = { petals: ["#ffd84a", "#ffc928", "#ffe684"], heart: "#c9661c" };
const BLOOMS = { left: PEACH, right: APRICOT };
const BARK = "#4a2f24";
const RED_SILK = ["#ffd9a0", "#e2362f", "#8a1420"] as const;
const LANTERN_LIGHT: Color = [255, 150, 90];
const PEACH_PETAL: Color = [255, 176, 196];
const TREE_SHARE = 0.76;
const TREE_FORKS = 4;
const BRANCH_FORKS = 3;

export const tet: SeasonArt = {
  /** A tree in bloom in a glazed pot, with red envelopes for luck. */
  paintProp(paint, { ground, height, side, x }, random) {
    const potHeight = height * (1 - TREE_SHARE);
    const tips: [number, number][] = [];
    const root = {
      x,
      y: ground - potHeight * 0.9,
      angle: -FULL_TURN / 4 + (random() - 0.5) * 0.2,
      length: height * 0.27,
      width: height * 0.035,
      forks: TREE_FORKS,
    };
    paintBranch(paint, random, root, BARK, (tipX, tipY) => tips.push([tipX, tipY]));
    // The trunk stays bare below the crown.
    const crown = tips.filter(([, y]) => y < ground - potHeight - height * 0.16);
    for (const [tipX, tipY] of crown) bloom(paint, random, tipX, tipY, height * (0.022 + random() * 0.012), BLOOMS[side]);
    for (let index = 0; index < 5; index += 1) {
      const [tipX, tipY] = crown[Math.floor(random() * crown.length)] ?? [x, ground - height / 2];
      paintEnvelope(paint, tipX, tipY, height * 0.075);
    }
    paintPot(paint, x, ground, potHeight);
    return [];
  },

  /** Branches reach in from both corners, and lanterns hang beside them. */
  paintGarland(paint, layout, random) {
    const { height, width } = layout;
    const scale = scaleOf(layout);
    const reach = Math.min(width * 0.085, height * 0.1);
    const bulbs: Bulb[] = [];
    for (const side of ["left", "right"] as const) {
      const isLeft = side === "left";
      const sign = isLeft ? 1 : -1;
      const twig = {
        x: isLeft ? -6 : width + 6,
        y: 30 * scale,
        angle: isLeft ? 0.22 : FULL_TURN / 2 - 0.22,
        length: reach,
        width: 6 * scale,
        forks: BRANCH_FORKS,
      };
      paintBranch(paint, random, twig, BARK, (x, y) => bloom(paint, random, x, y, (4.5 + random() * 3) * scale, BLOOMS[side]));
      for (const [share, drop] of [
        [0.24, 0.13],
        [0.31, 0.09],
      ] as const) {
        const x = (isLeft ? 0 : width) + sign * width * share;
        const y = height * drop;
        const size = Math.min(17 * scale, width * 0.03);
        paint.fillStyle = "#1c100c";
        paint.fillRect(x - 1, 0, 2, y - size);
        paintLantern(paint, x, y, size, RED_SILK);
        bulbs.push({ x, y, radius: size * 0.6, color: LANTERN_LIGHT });
      }
    }
    return bulbs;
  },

  drawAir: (frame) => drawFalling(frame, PEACH_PETAL, { size: 3.6, flatness: 0.55, speed: 0.022 }),
};

function bloom(paint: Paint, random: Random, x: number, y: number, size: number, { heart, petals }: Bloom): void {
  const petal = petals[Math.floor(random() * petals.length)] ?? heart;
  paintBlossom(paint, x + (random() - 0.5) * size, y + (random() - 0.5) * size, size, petal, heart, random() * FULL_TURN);
}

function paintEnvelope(paint: Paint, x: number, y: number, length: number): void {
  paint.fillStyle = "#e9c27a";
  paint.fillRect(x - 0.5, y, 1, length * 0.3);
  paint.fillStyle = "#c81e2c";
  paint.fillRect(x - length * 0.27, y + length * 0.3, length * 0.54, length);
  paint.fillStyle = "#f6d27c";
  paint.beginPath();
  paint.arc(x, y + length * 0.75, length * 0.15, 0, FULL_TURN);
  paint.fill();
}

function paintPot(paint: Paint, x: number, ground: number, height: number): void {
  const half = height * 0.62;
  const glaze = paint.createLinearGradient(x - half, 0, x + half, 0);
  glaze.addColorStop(0, "#8fa3b8");
  glaze.addColorStop(0.4, "#f2f4f2");
  glaze.addColorStop(1, "#7288a4");
  paint.fillStyle = glaze;
  paint.beginPath();
  paint.moveTo(x - half, ground - height);
  paint.quadraticCurveTo(x - half * 1.05, ground - height * 0.3, x - half * 0.62, ground);
  paint.lineTo(x + half * 0.62, ground);
  paint.quadraticCurveTo(x + half * 1.05, ground - height * 0.3, x + half, ground - height);
  paint.closePath();
  paint.fill();
  paint.strokeStyle = "#2c4f8f";
  paint.lineWidth = Math.max(1, height * 0.05);
  for (const share of [0.86, 0.22]) {
    paint.beginPath();
    paint.moveTo(x - half * (0.62 + share * 0.38), ground - height * share);
    paint.lineTo(x + half * (0.62 + share * 0.38), ground - height * share);
    paint.stroke();
  }
}

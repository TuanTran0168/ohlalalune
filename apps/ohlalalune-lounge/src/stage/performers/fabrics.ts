/** What a cloth is woven of, drawn over a piece of clothing that already has its colour and its roundness. */
import type { Paint } from "@/stage/drawing/brush";
import { type Color, css, mix, WHITE } from "@/stage/drawing/color";
import { asTexture, onceNeeded, shellGrain } from "@/stage/drawing/grains";
import { GRAIN_SIZE } from "@/stage/drawing/inks";
import { FULL_TURN } from "@/stage/drawing/numbers";

import { fold, soft } from "./modelling";

export type Fabric = "velvet" | "brocade" | "lace" | "silk" | "leather" | "eggshell" | "dotted" | "carved";

interface Colors {
  bright: Color;
  middle: Color;
  shadow: Color;
}

/** How wide and how long a piece of clothing is. */
export interface Extent {
  half: number;
  top: number;
  waist: number;
  bottom: number;
}

const GOLD: Color = [238, 200, 112];
const MEDALLION = { radius: 0.0155, acrossEvery: 0.052, downEvery: 0.05 } as const;
const LACE_FLOWER = { radius: 0.0062, acrossEvery: 0.023, downEvery: 0.025 } as const;
const PETALS = 5;

/** Places on a cloth in rows, every second row moved by half a step. */
function* rowsOf(
  { bottom, half, top }: Extent,
  { acrossEvery, downEvery }: { acrossEvery: number; downEvery: number },
): Generator<readonly [number, number]> {
  const reach = half * 1.8;
  for (let row = 0; top + row * downEvery < bottom + downEvery; row += 1) {
    const moved = row % 2 ? acrossEvery / 2 : 0;
    for (let x = moved; x < reach; x += acrossEvery) {
      yield [x, top + row * downEvery];
      if (x > 0) yield [-x, top + row * downEvery];
    }
  }
}

/** The pile of velvet is dark where one looks into it, and shines where it turns away. */
function velvet(paint: Paint, { bright, shadow }: Colors, { bottom, half, top, waist }: Extent): void {
  const length = bottom - top;
  const sheen = mix(bright, WHITE, 0.34);
  soft(paint, 0, top + length * 0.45, half * 0.62, length * 0.62, shadow, 0.62);
  soft(paint, -half * 0.86, top + length * 0.3, half * 0.2, length * 0.42, sheen, 0.6);
  soft(paint, half * 0.84, top + length * 0.34, half * 0.16, length * 0.42, sheen, 0.5);
  for (const [across, down] of [
    [-0.35, 0.16],
    [0.3, 0.34],
    [-0.2, 0.62],
    [0.4, 0.8],
  ] as const) {
    soft(paint, half * across, top + length * down, half * 0.16, length * 0.075, sheen, 0.26);
  }
  soft(paint, -half * 0.5, waist, half * 0.3, 0.014, sheen, 0.3);
}

/** Round signs of long life, woven in gold. */
function brocade(paint: Paint, { bright }: Colors, extent: Extent): void {
  const gold = mix(GOLD, bright, 0.25);
  paint.strokeStyle = css(gold, 0.62);
  paint.lineWidth = 0.0018;
  paint.beginPath();
  const { radius } = MEDALLION;
  for (const [x, y] of rowsOf(extent, MEDALLION)) {
    paint.moveTo(x + radius, y);
    paint.arc(x, y, radius, 0, FULL_TURN);
    paint.moveTo(x - radius * 0.62, y);
    paint.lineTo(x + radius * 0.62, y);
    paint.moveTo(x, y - radius * 0.7);
    paint.lineTo(x, y + radius * 0.7);
    for (const side of [-1, 1]) {
      paint.moveTo(x - radius * 0.45, y + side * radius * 0.38);
      paint.lineTo(x + radius * 0.45, y + side * radius * 0.38);
    }
  }
  paint.stroke();
}

/** Small white flowers, over a colour that grows deeper towards the hem. */
function lace(paint: Paint, { bright, shadow }: Colors, extent: Extent): void {
  const { bottom, half, top, waist } = extent;
  const dye = paint.createLinearGradient(0, waist, 0, bottom);
  dye.addColorStop(0, css(shadow, 0));
  dye.addColorStop(1, css(shadow, 0.72));
  paint.fillStyle = dye;
  paint.fillRect(-half * 3, waist, half * 6, bottom - waist + 0.1);
  paint.fillStyle = css(mix(bright, WHITE, 0.7), 0.5);
  paint.beginPath();
  const { radius } = LACE_FLOWER;
  for (const [x, y] of rowsOf({ bottom, half, top, waist }, LACE_FLOWER)) {
    for (let petal = 0; petal < PETALS; petal += 1) {
      const angle = (petal / PETALS) * FULL_TURN + y * 40;
      const [petalX, petalY] = [x + Math.cos(angle) * radius * 0.62, y + Math.sin(angle) * radius * 0.62];
      paint.moveTo(petalX + radius * 0.36, petalY);
      paint.arc(petalX, petalY, radius * 0.36, 0, FULL_TURN);
    }
  }
  paint.fill();
}

/** Long, soft streaks of light that run down with the cloth. */
function silk(paint: Paint, { bright, shadow }: Colors, { bottom, half, top }: Extent): void {
  const length = bottom - top;
  const light = mix(bright, WHITE, 0.75);
  for (const [across, down, width, tall, strength] of [
    [-0.42, 0.3, 0.12, 0.34, 0.75],
    [0.16, 0.46, 0.08, 0.3, 0.6],
    [-0.16, 0.74, 0.1, 0.24, 0.6],
    [0.52, 0.7, 0.08, 0.22, 0.45],
  ] as const) {
    soft(paint, half * across, top + length * down, half * width, length * tall, light, strength);
  }
  soft(paint, half * 0.34, top + length * 0.5, half * 0.1, length * 0.36, shadow, 0.32);
}

/** Hard, narrow lights along the folds. */
function leather(paint: Paint, { bright }: Colors, { half, top, waist }: Extent): void {
  const shine = mix(bright, WHITE, 0.6);
  fold(paint, shine, 0.0036, 0.9, () => {
    for (const side of [-1, 1]) {
      paint.moveTo(side * half * 0.84, top + 0.05);
      paint.quadraticCurveTo(side * half * 0.74, (top + waist) / 2, side * half * 0.8, waist);
      paint.moveTo(side * half * 0.98, top + 0.1);
      paint.quadraticCurveTo(side * half * 0.8, top + 0.125, side * half * 0.66, top + 0.15);
    }
  });
  soft(paint, -half * 0.8, top + 0.05, half * 0.2, 0.05, shine, 0.5);
}

/** On a lacquer painting a dress is laid with crushed eggshell. */
const shells = onceNeeded(() => asTexture(shellGrain(), [84, 44, 30]));
const SHELLS_WIDE = 0.3;
const SHELL_STRENGTH = 0.85;

function eggshell(paint: Paint, _: Colors, { bottom, half, top }: Extent): void {
  const pattern = paint.createPattern(shells(), "repeat");
  if (!pattern) return;
  pattern.setTransform(new DOMMatrix().scale(SHELLS_WIDE / GRAIN_SIZE));
  paint.globalAlpha = SHELL_STRENGTH;
  paint.fillStyle = pattern;
  paint.fillRect(-half * 3, top, half * 6, bottom - top + 0.1);
  paint.globalAlpha = 1;
}

/** In old prints the shadow of a cloth is dots that grow towards the hem. */
const PRINTED_DOT = { radius: 0.0052, acrossEvery: 0.0125, downEvery: 0.0108 } as const;

function dotted(paint: Paint, { shadow }: Colors, extent: Extent): void {
  const { bottom, top } = extent;
  paint.fillStyle = css(shadow, 0.42);
  paint.beginPath();
  for (const [x, y] of rowsOf(extent, PRINTED_DOT)) {
    const radius = PRINTED_DOT.radius * Math.sqrt(Math.max(0, (y - top) / (bottom - top)));
    paint.moveTo(x + radius, y);
    paint.arc(x, y, radius, 0, FULL_TURN);
  }
  paint.fill();
}

/** A gouge follows the folds, from a point at the waist to a wide cut at the hem. */
const CUTS_ACROSS = 13;

function carved(paint: Paint, { shadow }: Colors, { bottom, half, top, waist }: Extent): void {
  paint.fillStyle = css(shadow, 0.8);
  paint.beginPath();
  for (let cut = 0; cut < CUTS_ACROSS; cut += 1) {
    const side = (cut / (CUTS_ACROSS - 1)) * 2 - 1;
    const begins = waist + (bottom - waist) * (cut % 3) * 0.07;
    const [from, to] = [side * half * 0.8, side * half * 1.9];
    paint.moveTo(from, begins);
    paint.lineTo(to + half * 0.05, bottom);
    paint.lineTo(to - half * 0.05, bottom);
    // Above the waist there are only a few short ones.
    if (cut % 2) continue;
    paint.moveTo(side * half * 0.9, top + (waist - top) * 0.45);
    paint.lineTo(from + half * 0.02, waist);
    paint.lineTo(from - half * 0.02, waist);
  }
  paint.fill();
}

export const FABRICS: Record<Fabric, (paint: Paint, colors: Colors, extent: Extent) => void> = {
  velvet,
  brocade,
  lace,
  silk,
  leather,
  eggshell,
  dotted,
  carved,
};

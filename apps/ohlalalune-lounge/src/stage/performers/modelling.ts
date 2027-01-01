/** How a flat shape gets its roundness: soft light and soft shade instead of outlines. */
import type { Paint } from "@/stage/drawing/brush";
import { type Color, css, mix, WHITE } from "@/stage/drawing/color";
import { FULL_TURN, type Point } from "@/stage/drawing/numbers";

/** A patch of light or shade that fades out to all sides. */
export function soft(paint: Paint, x: number, y: number, radiusX: number, radiusY: number, color: Color, alpha: number): void {
  const fade = paint.createRadialGradient(0, 0, 0, 0, 0, 1);
  fade.addColorStop(0, css(color, alpha));
  fade.addColorStop(0.5, css(color, alpha * 0.55));
  fade.addColorStop(1, css(color, 0));
  paint.save();
  paint.translate(x, y);
  paint.scale(radiusX, radiusY);
  paint.fillStyle = fade;
  paint.beginPath();
  paint.arc(0, 0, 1, 0, FULL_TURN);
  paint.fill();
  paint.restore();
}

const FOLD_PASSES = [
  [2.8, 0.14],
  [1.7, 0.2],
  [0.7, 0.3],
] as const;

/** A fold in cloth: dark in the middle, and lost in the cloth on both sides. */
export function fold(paint: Paint, color: Color, width: number, strength: number, trace: () => void): void {
  paint.lineCap = "round";
  for (const [wider, alpha] of FOLD_PASSES) {
    paint.strokeStyle = css(color, alpha * strength);
    paint.lineWidth = width * wider;
    paint.beginPath();
    trace();
    paint.stroke();
  }
}

/** From the edge of a limb to where the lamps hit it: how wide, how far towards the light, and how bright. */
const ROUNDING = [
  [1, 0, 0],
  [0.86, 0.035, 0.24],
  [0.72, 0.065, 0.46],
  [0.56, 0.095, 0.68],
  [0.38, 0.125, 0.86],
  [0.2, 0.15, 1],
] as const;
const STEPS = 12;

export interface Limb {
  /** How wide it is where it starts and where it ends. */
  widths: readonly [number, number];
  bright: Color;
  shade: Color;
  /** Where its cloth is creased, as shares of its length. */
  creases?: readonly number[];
}

/** An arm or a leg along a bend. It starts round, as a shoulder does, and is cut off where it ends. */
export function roundLimb(
  paint: Paint,
  [from, bend, to]: readonly [Point, Point, Point],
  { bright, creases = [], shade, widths: [thick, thin] }: Limb,
): void {
  const sectionAt = (part: number) => {
    const rest = 1 - part;
    const at = (axis: 0 | 1) => rest * rest * from[axis] + 2 * rest * part * bend[axis] + part * part * to[axis];
    const along = (axis: 0 | 1) => rest * (bend[axis] - from[axis]) + part * (to[axis] - bend[axis]);
    const length = Math.hypot(along(0), along(1)) || 1;
    const [alongX, alongY] = [along(0) / length, along(1) / length];
    return { x: at(0), y: at(1), alongX, alongY, half: (thick + (thin - thick) * part) / 2 };
  };
  const spine = Array.from({ length: STEPS + 1 }, (_, step) => sectionAt(step / STEPS));
  const start = sectionAt(0);
  const startAngle = Math.atan2(start.alongY, start.alongX);
  for (const [share, towardsLight, brightness] of ROUNDING) {
    paint.fillStyle = css(mix(shade, bright, brightness), 1);
    const shift = thick * towardsLight;
    paint.beginPath();
    // Every layer reaches the end of the shoulder, or the shoulder would look like a ball.
    const reach = start.half * (1 - share);
    paint.arc(
      start.x - shift - start.alongX * reach,
      start.y - shift - start.alongY * reach,
      start.half * share,
      startAngle + Math.PI / 2,
      startAngle + Math.PI * 1.5,
    );
    for (const { alongX, alongY, half, x, y } of spine)
      paint.lineTo(x - shift * alongY ** 2 + alongY * half * share, y - shift * alongX ** 2 - alongX * half * share);
    for (const { alongX, alongY, half, x, y } of spine.toReversed())
      paint.lineTo(x - shift * alongY ** 2 - alongY * half * share, y - shift * alongX ** 2 + alongX * half * share);
    paint.closePath();
    paint.fill();
  }
  if (creases.length === 0) return;
  fold(paint, shade, thick * 0.07, 0.75, () => {
    for (const part of creases) {
      const { alongX, alongY, half, x, y } = sectionAt(part);
      paint.moveTo(x + alongY * half * 0.85, y - alongX * half * 0.85);
      paint.quadraticCurveTo(
        x + alongX * half * 0.5,
        y + alongY * half * 0.5,
        x - alongY * half * 0.35,
        y + alongX * half * 0.35,
      );
    }
  });
}

/** Hair is brightest where the lamps hit the crown, and dark at the ends. */
export function hairTone(paint: Paint, hair: Color, light: Color, from = -0.165, to = 0.03): CanvasGradient {
  const tone = paint.createLinearGradient(-0.03, from, 0.02, to);
  tone.addColorStop(0, css(mix(mix(hair, light, 0.34), WHITE, 0.05), 1));
  tone.addColorStop(0.35, css(mix(hair, light, 0.1), 1));
  tone.addColorStop(1, css(mix(hair, [0, 0, 0], 0.3), 1));
  return tone;
}

/** Draws only inside the shape that was just filled. */
export function inside(paint: Paint, draw: () => void): void {
  paint.save();
  paint.clip();
  draw();
  paint.restore();
}

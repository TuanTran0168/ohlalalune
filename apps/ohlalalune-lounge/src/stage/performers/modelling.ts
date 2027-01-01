/** How a flat shape gets its roundness: soft light and soft shade instead of outlines. */
import type { Paint } from "@/stage/drawing/brush";
import { type Color, css, mix, WHITE } from "@/stage/drawing/color";
import { FULL_TURN } from "@/stage/drawing/numbers";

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

/** What instruments are made of. */
import type { Paint } from "@/stage/drawing/brush";
import { FULL_TURN, type Point } from "@/stage/drawing/numbers";

export function oval(paint: Paint, x: number, y: number, radiusX: number, radiusY: number, fill: string, turn = 0): void {
  paint.fillStyle = fill;
  paint.beginPath();
  paint.ellipse(x, y, radiusX, radiusY, turn, 0, FULL_TURN);
  paint.fill();
}

/** A stick, a stand or a strap through these points. */
export function rod(paint: Paint, points: readonly Point[], width: number, color: string): void {
  paint.strokeStyle = color;
  paint.lineWidth = width;
  paint.lineCap = "round";
  paint.lineJoin = "round";
  paint.beginPath();
  points.forEach(([x, y], index) => (index ? paint.lineTo(x, y) : paint.moveTo(x, y)));
  paint.stroke();
}

import { clothed, drawPerson, hand, oval, type Playing, shoe, sleeve } from "./musician";
import { CAJONIST } from "./people";
import { strokeAt } from "./strokes";

/** Sits on the drum itself: a wooden box. */
export function drawCajonist(playing: Playing): void {
  const { beat, colors, groove, paint } = playing;
  drawPerson(
    playing,
    { hips: [0, -0.27], shoulders: [0, -0.59], half: 0.09, head: [0, -0.695], facing: 0 },
    "waistcoat",
    CAJONIST,
  );
  paint.fillStyle = colors.wood;
  paint.strokeStyle = colors.edge;
  paint.lineWidth = 0.007;
  paint.beginPath();
  paint.roundRect(-0.105, -0.29, 0.21, 0.28, 0.012);
  paint.fill();
  paint.stroke();
  oval(paint, 0, -0.12, 0.03, 0.03, colors.black);
  for (const side of [-1, 1] as const) {
    clothed(
      paint,
      [
        [side * 0.05, -0.29],
        [side * 0.15, -0.27],
        [side * 0.145, -0.03],
      ],
      0.062,
      colors.trousers,
    );
    shoe(paint, side * 0.15, -0.012, side, colors);
    const tap = strokeAt(beat, 1, side > 0 ? 0 : 0.5) * 0.05 * groove;
    clothed(
      paint,
      [
        [side * 0.082, -0.54],
        [side * 0.125, -0.4],
        [side * 0.052, -0.275 + tap],
      ],
      0.042,
      sleeve(colors, "waistcoat"),
    );
    hand(paint, side * 0.046, -0.258 + tap, colors);
  }
}

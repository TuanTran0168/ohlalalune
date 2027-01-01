import type { Paint } from "@/stage/drawing/brush";
import { FULL_TURN } from "@/stage/drawing/numbers";

import { clothed, drawPerson, hand, limb, oval, type Playing, sleeve, type BandColors } from "./musician";
import { DRUMMER } from "./people";
import { strokeAt } from "./strokes";

const RISER = 0.1;

/** A drum kit on its riser, half hiding whoever plays it. */
export function drawDrummer(playing: Playing): void {
  const { beat, colors, groove, paint } = playing;
  paint.fillStyle = colors.black;
  paint.strokeStyle = colors.edge;
  paint.lineWidth = 0.007;
  paint.beginPath();
  paint.roundRect(-0.42, -RISER, 0.84, RISER, 0.01);
  paint.fill();
  paint.stroke();

  paint.save();
  paint.translate(0, -RISER);
  drawPerson(playing, { hips: [0, -0.28], shoulders: [0, -0.56], half: 0.09, head: [0, -0.66], facing: 0 }, "waistcoat", DRUMMER);

  const ride = strokeAt(beat, 1) * groove;
  const snare = strokeAt(beat, 2, 1) * groove;
  const arms = sleeve(colors, "waistcoat");
  stand(paint, colors, -0.3, -0.56);
  stand(paint, colors, 0.31, -0.6);
  cymbal(paint, colors, -0.3, -0.56, -0.12 + strokeAt(beat, 4) * 0.12 * groove);
  cymbal(paint, colors, 0.31, -0.6, 0.14 - ride * 0.1);

  // Two toms over the bass drum, a floor tom and the snare.
  tom(paint, colors, -0.1, -0.42, 0.078);
  tom(paint, colors, 0.1, -0.42, 0.078);
  tom(paint, colors, 0.27, -0.23, 0.1);
  tom(paint, colors, -0.25, -0.25, 0.082);
  const push = strokeAt(beat, 2) * 0.006 * groove;
  oval(paint, 0, -0.19, 0.185 + push, 0.185 + push, colors.darkWood);
  oval(paint, 0, -0.19, 0.162, 0.162, colors.ivory);
  oval(paint, 0, -0.19, 0.06, 0.06, colors.brassShade);
  paint.strokeStyle = colors.chrome;
  paint.lineWidth = 0.009;
  paint.beginPath();
  paint.arc(0, -0.19, 0.175, 0, FULL_TURN);
  paint.stroke();

  const left = -0.34 - (1 - snare) * 0.07;
  const right = -0.63 - (1 - ride) * 0.05;
  clothed(
    paint,
    [
      [-0.085, -0.52],
      [-0.155, -0.42],
      [-0.155, left - 0.06],
    ],
    0.042,
    arms,
  );
  clothed(
    paint,
    [
      [0.085, -0.52],
      [0.165, -0.47],
      [0.2, right + 0.03],
    ],
    0.042,
    arms,
  );
  limb(
    paint,
    [
      [-0.155, left - 0.07],
      [-0.25, left],
    ],
    0.01,
    colors.wood,
  );
  limb(
    paint,
    [
      [0.2, right + 0.02],
      [0.3, right],
    ],
    0.01,
    colors.wood,
  );
  hand(paint, -0.155, left - 0.07, colors);
  hand(paint, 0.2, right + 0.02, colors);
  paint.restore();
}

function stand(paint: Paint, { chrome }: BandColors, x: number, top: number): void {
  limb(
    paint,
    [
      [x, top],
      [x, -0.05],
    ],
    0.009,
    chrome,
  );
  limb(
    paint,
    [
      [x - 0.05, -0.004],
      [x, -0.08],
      [x + 0.05, -0.004],
    ],
    0.008,
    chrome,
  );
}

function cymbal(paint: Paint, { brass, brassShade }: BandColors, x: number, y: number, tilt: number): void {
  paint.save();
  paint.translate(x, y);
  paint.rotate(tilt);
  oval(paint, 0, 0.004, 0.115, 0.015, brassShade);
  oval(paint, 0, 0, 0.115, 0.012, brass);
  oval(paint, 0, -0.008, 0.026, 0.01, brass);
  paint.restore();
}

function tom(paint: Paint, { chrome, darkWood, ivory, wood }: BandColors, x: number, y: number, radius: number): void {
  const shell = paint.createLinearGradient(x - radius, 0, x + radius, 0);
  shell.addColorStop(0, darkWood);
  shell.addColorStop(0.35, wood);
  shell.addColorStop(1, darkWood);
  paint.fillStyle = shell;
  paint.beginPath();
  paint.ellipse(x, y + radius * 1.1, radius, radius * 0.28, 0, 0, Math.PI);
  paint.lineTo(x - radius, y);
  paint.lineTo(x + radius, y);
  paint.closePath();
  paint.fill();
  oval(paint, x, y, radius * 1.03, radius * 0.31, chrome);
  oval(paint, x, y - 0.003, radius * 0.94, radius * 0.25, ivory);
}

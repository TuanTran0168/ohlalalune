import { type Color, css, mix, WHITE } from "@/stage/drawing/color";

import { boomMicrophone, oval, rod } from "./gear";
import { clothOf } from "./light";
import { drawArm, drawPerson, drawStandingLegs } from "./musician";
import type { Body, Musician, Playing } from "./playing";

const BODY: Body = { hips: [0, -0.4], shoulders: [0, -0.735], half: 0.09, facing: -1 };
const BAMBOO: Color = [226, 176, 96];
/** From the lips, along the flute, which hangs down a little. */
const FLUTE = { from: 0.05, to: -0.31, half: 0.0092, turn: -0.07 } as const;
const KNOTS = [-0.03, -0.27] as const;
const HOLES = [-0.1, -0.122, -0.144, -0.178, -0.2, -0.222] as const;
const TASSEL: Color = [196, 34, 48];

/** Stands with a bamboo flute, held to the side. */
export function drawFlutist(playing: Playing, musician: Musician): void {
  const { colors, nod, paint } = playing;
  boomMicrophone(paint, colors, -0.29, [-0.09, -0.845]);
  drawStandingLegs(playing, BODY.hips, 0.042);
  drawPerson(playing, BODY, musician);
  drawArm(playing, BODY, musician, 1, [-0.088, -0.752 + nod * 0.35], { seen: 0.94 });
  drawFlute(playing);
  drawArm(playing, BODY, musician, -1, [-0.188, -0.742 + nod * 0.35]);
}

function drawFlute({ beat, colors, groove, nod, paint }: Playing): void {
  const { bright, shade } = clothOf(colors, BAMBOO);
  const { from, half, to, turn } = FLUTE;
  paint.save();
  // It never leaves the lips.
  paint.translate(-0.012 + nod * 0.4, -0.787 + nod * 0.35);
  paint.rotate(turn);
  const cane = paint.createLinearGradient(0, -half, 0, half);
  cane.addColorStop(0, css(mix(bright, WHITE, 0.35 * colors.brightness)));
  cane.addColorStop(0.45, css(bright));
  cane.addColorStop(1, css(mix(shade, bright, 0.3)));
  paint.fillStyle = cane;
  paint.beginPath();
  paint.roundRect(to, -half, from - to, half * 2, half * 0.5);
  paint.fill();
  paint.fillStyle = css(mix(shade, bright, 0.35));
  for (const knot of [...KNOTS, to + 0.004, from - 0.008]) paint.fillRect(knot, -half * 1.08, 0.0042, half * 2.16);
  for (const hole of HOLES) oval(paint, hole, -0.0024, 0.0036, 0.0027, colors.black);
  // The tassel swings after the music.
  const swing = Math.sin(beat * Math.PI) * 0.012 * groove;
  const red = css(clothOf(colors, TASSEL).bright);
  rod(
    paint,
    [
      [to + 0.012, half],
      [to + 0.012 + swing * 0.5, 0.045],
    ],
    0.0026,
    red,
  );
  rod(
    paint,
    [
      [to + 0.012 + swing * 0.5, 0.05],
      [to + 0.012 + swing, 0.094],
    ],
    0.0088,
    red,
  );
  paint.restore();
}

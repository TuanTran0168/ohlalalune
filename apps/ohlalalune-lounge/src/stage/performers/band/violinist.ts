import { css, mix, WHITE } from "@/stage/drawing/color";
import { FULL_TURN, type Point } from "@/stage/drawing/numbers";
import { inside, soft } from "@/stage/performers/modelling";

import { oval, rod, strings } from "./gear";
import { clothOf } from "./light";
import { drawArm, drawHand, drawPerson, drawStandingLegs } from "./musician";
import { VIOLINIST } from "./people";
import type { Body, Playing } from "./playing";

const BODY: Body = { hips: [0, -0.4], shoulders: [0, -0.735], half: 0.09, facing: 1 };
/** Under the chin, pointing to the side and a little down. */
const VIOLIN = { at: [0.035, -0.752], turn: -0.06, flat: 0.72 } as const;
/** Where the bow crosses the strings, and its direction towards the hand. */
const CROSSING: Point = [0.118, -0.768];
const BOW = { towardsHand: [-0.8, 0.6], length: 0.37, nearest: 0.1, farthest: 0.27 } as const;
/** One bow lasts two beats. */
const BEATS_IN_BOW = 2;

/** Stands with a violin, and draws long bows. */
export function drawViolinist(playing: Playing): void {
  const { beat, colors, groove, nod, paint } = playing;
  drawStandingLegs(playing, BODY.hips, 0.042);
  drawPerson(playing, BODY, VIOLINIST);
  const holding = drawArm(playing, BODY, VIOLINIST, 1, [0.222, -0.74 + nod * 0.4]);
  drawViolin(playing);
  drawHand(playing, VIOLINIST, holding);

  const drawn = (0.5 - 0.5 * Math.cos((beat / BEATS_IN_BOW / 2) * FULL_TURN)) * groove;
  const away = BOW.nearest + (BOW.farthest - BOW.nearest) * drawn;
  const [alongX, alongY] = BOW.towardsHand;
  const on = (distance: number): Point => [CROSSING[0] + alongX * distance, CROSSING[1] + alongY * distance];
  const [frog, tip] = [on(away), on(away - BOW.length)];
  rod(paint, [frog, tip], 0.0026, colors.ivory);
  const lifted = (point: Point, by: number): Point => [point[0] - alongY * by, point[1] + alongX * by];
  rod(paint, [lifted(frog, 0.011), lifted(tip, 0.006)], 0.0052, colors.wood);
  drawArm(playing, BODY, VIOLINIST, -1, [frog[0] - 0.012, frog[1] + 0.004], { elbow: "out", seen: 0.94 });
}

function drawViolin({ colors, nod, paint }: Playing): void {
  const { bright, shade } = clothOf(colors, [186, 84, 32]);
  paint.save();
  paint.translate(VIOLIN.at[0] + nod * 0.7, VIOLIN.at[1] + nod * 0.35);
  paint.rotate(VIOLIN.turn);
  paint.scale(1, VIOLIN.flat);
  paint.fillStyle = css(mix(shade, bright, 0.3));
  paint.fillRect(0.16, -0.011, 0.115, 0.022);
  oval(paint, 0.282, 0.002, 0.0135, 0.0125, css(mix(shade, bright, 0.55)));
  const varnish = paint.createRadialGradient(0.06, -0.02, 0.005, 0.085, 0, 0.11);
  varnish.addColorStop(0, css(mix(bright, WHITE, 0.3 * colors.brightness)));
  varnish.addColorStop(0.5, css(bright));
  varnish.addColorStop(1, css(mix(shade, bright, 0.25)));
  paint.fillStyle = varnish;
  paint.beginPath();
  paint.moveTo(0, 0);
  paint.bezierCurveTo(0, -0.062, 0.05, -0.064, 0.066, -0.042);
  paint.bezierCurveTo(0.078, -0.03, 0.094, -0.03, 0.104, -0.042);
  paint.bezierCurveTo(0.124, -0.056, 0.17, -0.046, 0.17, 0);
  paint.bezierCurveTo(0.17, 0.046, 0.124, 0.056, 0.104, 0.042);
  paint.bezierCurveTo(0.094, 0.03, 0.078, 0.03, 0.066, 0.042);
  paint.bezierCurveTo(0.05, 0.064, 0, 0.062, 0, 0);
  paint.fill();
  inside(paint, () => soft(paint, 0.085, 0.05, 0.1, 0.03, shade, 0.8));
  paint.strokeStyle = colors.black;
  paint.lineWidth = 0.0032;
  paint.beginPath();
  for (const side of [-1, 1]) {
    paint.moveTo(0.064, side * 0.021);
    paint.bezierCurveTo(0.074, side * 0.03, 0.086, side * 0.016, 0.098, side * 0.025);
  }
  paint.stroke();
  paint.fillStyle = colors.black;
  paint.fillRect(0.012, -0.0085, 0.046, 0.017);
  paint.fillRect(0.105, -0.0085, 0.16, 0.017);
  paint.fillStyle = colors.ivory;
  paint.fillRect(0.078, -0.014, 0.005, 0.028);
  strings(paint, colors, 0.265, 0.05, 4, 0.0068);
  paint.restore();
}

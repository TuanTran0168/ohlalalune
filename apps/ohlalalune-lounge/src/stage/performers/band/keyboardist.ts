import type { Color } from "@/stage/drawing/color";
import { css, mix, WHITE } from "@/stage/drawing/color";
import { soft } from "@/stage/performers/modelling";

import { lacquer, rod } from "./gear";
import { underLamps } from "./light";
import { drawArm, drawPerson, drawStandingLegs } from "./musician";
import { KEYBOARDIST } from "./people";
import type { Body, Playing } from "./playing";
import { liftAt } from "./strokes";

/** Which hand, how often it plays, and where in the beat it starts. */
const HANDS = [
  [-1, 1, 0],
  [1, 0.5, 0.25],
] as const;
const BODY: Body = { hips: [0, -0.4], shoulders: [0, -0.745], half: 0.096, facing: 0 };
const RED: Color = [196, 30, 40];
/** The keyboard, from its far edge to its near one. */
const KEYS = { back: -0.492, front: -0.458, half: 0.3, count: 36 } as const;
const PANEL_BOTTOM = -0.396;
/** Where black keys are in an octave of seven white ones. */
const BLACK_KEYS = new Set([0, 1, 3, 4, 5]);
const SCREEN: Color = [150, 206, 255];

/** A red stage keyboard with weighted keys, and the sheets on a tablet. It goes where no grand piano can. */
export function drawKeyboardist(playing: Playing): void {
  const { beat, colors, groove, paint } = playing;
  drawStandingLegs(playing, BODY.hips);
  drawPerson(playing, BODY, KEYBOARDIST);
  rod(
    paint,
    [
      [-0.19, -0.012],
      [0.17, -0.4],
    ],
    0.017,
    colors.black,
  );
  rod(
    paint,
    [
      [0.19, -0.012],
      [-0.17, -0.4],
    ],
    0.017,
    colors.black,
  );
  for (const side of [-1, 1]) {
    rod(
      paint,
      [
        [side * 0.155, -0.008],
        [side * 0.225, -0.008],
      ],
      0.016,
      colors.black,
    );
  }
  drawKeys(playing);
  for (const [side, every, from] of HANDS) {
    drawArm(playing, BODY, KEYBOARDIST, side, [side * 0.1, -0.515 - liftAt(beat, every, from) * 0.03 * groove], {
      seen: 0.72,
    });
  }
  drawPanel(playing);
  drawTablet(playing);
}

function drawKeys({ colors, paint }: Playing): void {
  const { back, count, front, half } = KEYS;
  paint.fillStyle = colors.black;
  paint.beginPath();
  paint.roundRect(-half - 0.022, back - 0.006, half * 2 + 0.044, front - back + 0.02, 0.008);
  paint.fill();
  paint.fillStyle = colors.ivory;
  paint.fillRect(-half, back, half * 2, front - back);
  const width = (half * 2) / count;
  paint.fillStyle = colors.black;
  for (let key = 1; key < count; key += 1) {
    const x = -half + key * width;
    paint.fillRect(x - 0.0006, back, 0.0012, front - back);
    if (BLACK_KEYS.has((key - 1) % 7)) paint.fillRect(x - width * 0.3, back + 0.012, width * 0.6, front - back - 0.012);
  }
}

/** The audience sees its back. */
function drawPanel({ colors, paint }: Playing): void {
  const half = KEYS.half + 0.022;
  paint.fillStyle = lacquer(paint, colors, RED, -half, half);
  paint.beginPath();
  paint.roundRect(-half, KEYS.front, half * 2, PANEL_BOTTOM - KEYS.front, 0.01);
  paint.fill();
  soft(paint, -0.08, KEYS.front + 0.01, 0.2, 0.008, WHITE, 0.4 * colors.brightness);
  paint.fillStyle = css(mix(underLamps(colors, RED, 0.1), [20, 6, 10], 0.55));
  paint.fillRect(-half + 0.01, PANEL_BOTTOM - 0.014, half * 2 - 0.02, 0.006);
  // The cables go down behind the stand.
  paint.strokeStyle = colors.black;
  paint.lineWidth = 0.005;
  paint.beginPath();
  paint.moveTo(0.12, PANEL_BOTTOM - 0.02);
  paint.bezierCurveTo(0.13, -0.3, 0.06, -0.2, 0.1, -0.01);
  paint.moveTo(0.14, PANEL_BOTTOM - 0.02);
  paint.bezierCurveTo(0.16, -0.28, 0.1, -0.16, 0.2, -0.01);
  paint.stroke();
}

function drawTablet({ colors, paint }: Playing): void {
  rod(
    paint,
    [
      [-0.25, -0.4],
      [-0.25, -0.56],
    ],
    0.007,
    colors.chrome,
  );
  soft(paint, -0.245, -0.6, 0.09, 0.07, SCREEN, 0.22);
  paint.save();
  paint.translate(-0.25, -0.595);
  paint.rotate(-0.06);
  paint.fillStyle = colors.black;
  paint.beginPath();
  paint.roundRect(-0.052, -0.037, 0.104, 0.074, 0.006);
  paint.fill();
  paint.restore();
}

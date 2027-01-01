import { type Color, css, mix, WHITE } from "@/stage/drawing/color";
import { inside, soft } from "@/stage/performers/modelling";

import { lacquer, oval, rod } from "./gear";
import { underLamps } from "./light";
import { drawArm, drawLap, drawLeg, drawPerson } from "./musician";
import { PIANIST } from "./people";
import type { Body, Playing } from "./playing";
import { liftAt } from "./strokes";

const KEYS = { from: -0.212, to: -0.072, y: -0.378, count: 14 } as const;
const BODY: Body = { hips: [-0.335, -0.205], shoulders: [-0.315, -0.54], half: 0.088, facing: 1 };
const EBONY: Color = [30, 23, 29];
const IRON: Color = [206, 152, 74];
const STRINGS = 11;
const LEGS = [-0.05, 0.24, 0.48] as const;
/** Where black keys are in an octave of seven white ones. */
const BLACK_KEYS = new Set([0, 1, 3, 4, 5]);

/** A grand piano with its lid open, and somebody in a dinner jacket. */
export function drawPianist(playing: Playing): void {
  const { beat, colors, groove, paint } = playing;
  drawLid(playing);
  drawCase(playing);
  // The bench.
  paint.fillStyle = lacquer(paint, colors, EBONY, -0.44, -0.23);
  paint.fillRect(-0.42, -0.19, 0.016, 0.19);
  paint.fillRect(-0.262, -0.19, 0.016, 0.19);
  paint.beginPath();
  paint.roundRect(-0.435, -0.218, 0.2, 0.034, 0.012);
  paint.fill();
  const left = liftAt(beat, 1) * 0.03 * groove;
  const right = liftAt(beat, 0.5, 0.25) * 0.03 * groove;
  drawPerson(playing, BODY, PIANIST);
  drawLap(playing, BODY);
  drawLeg(
    playing,
    [
      [-0.325, -0.212],
      [-0.165, -0.222],
      [-0.158, -0.026],
    ],
    1,
  );
  // The far arm first.
  drawArm(playing, BODY, PIANIST, 1, [-0.126, -0.402 - right]);
  drawArm(playing, BODY, PIANIST, -1, [-0.196, -0.392 - left]);
}

/** Polished black, with the strings on their golden frame under it. */
function drawLid({ colors, paint }: Playing): void {
  const ebony = underLamps(colors, EBONY, 0.08);
  const shine = paint.createLinearGradient(0.1, -0.44, 0.44, -0.76);
  shine.addColorStop(0, css(ebony));
  shine.addColorStop(0.45, css(mix(ebony, colors.light, 0.16)));
  shine.addColorStop(0.55, css(mix(ebony, colors.light, 0.05)));
  shine.addColorStop(1, css(mix(ebony, colors.light, 0.24)));
  paint.fillStyle = shine;
  paint.strokeStyle = colors.edge;
  paint.lineWidth = 0.007;
  paint.beginPath();
  paint.moveTo(-0.05, -0.42);
  paint.lineTo(0.4, -0.78);
  paint.quadraticCurveTo(0.58, -0.66, 0.53, -0.42);
  paint.closePath();
  paint.fill();
  paint.stroke();
  const gold = underLamps(colors, IRON, 0.18);
  paint.fillStyle = css(mix(gold, [60, 32, 16], 0.25));
  paint.beginPath();
  paint.moveTo(0.02, -0.43);
  paint.bezierCurveTo(0.12, -0.48, 0.3, -0.486, 0.49, -0.462);
  paint.lineTo(0.5, -0.43);
  paint.closePath();
  paint.fill();
  inside(paint, () => soft(paint, 0.26, -0.47, 0.2, 0.02, mix(gold, WHITE, 0.3), 0.8 * colors.brightness));
  paint.strokeStyle = colors.chrome;
  paint.lineWidth = 0.0016;
  paint.beginPath();
  for (let string = 0; string < STRINGS; string += 1) {
    paint.moveTo(0.06 + string * 0.03, -0.436);
    paint.lineTo(0.13 + string * 0.033, -0.472);
  }
  paint.stroke();
  // The prop that holds it open.
  rod(
    paint,
    [
      [0.36, -0.44],
      [0.43, -0.74],
    ],
    0.008,
    css(mix(ebony, colors.light, 0.2)),
  );
}

function drawCase({ colors, paint }: Playing): void {
  for (const x of LEGS) {
    paint.fillStyle = lacquer(paint, colors, EBONY, x - 0.022, x + 0.022);
    paint.beginPath();
    paint.moveTo(x - 0.022, -0.31);
    paint.lineTo(x + 0.022, -0.31);
    paint.lineTo(x + 0.009, -0.026);
    paint.lineTo(x - 0.009, -0.026);
    paint.closePath();
    paint.fill();
    oval(paint, x, -0.014, 0.013, 0.013, colors.brassShade);
  }
  // The pedals, on their lyre.
  for (const x of [0.02, 0.05]) {
    rod(
      paint,
      [
        [x, -0.3],
        [x, -0.05],
      ],
      0.007,
      colors.black,
    );
  }
  rod(
    paint,
    [
      [-0.012, -0.036],
      [0.06, -0.036],
    ],
    0.01,
    colors.brass,
  );
  const ebony = underLamps(colors, EBONY, 0.08);
  paint.fillStyle = css(ebony);
  paint.beginPath();
  paint.moveTo(-0.1, -0.44);
  paint.lineTo(0.5, -0.44);
  paint.quadraticCurveTo(0.57, -0.44, 0.56, -0.37);
  paint.quadraticCurveTo(0.54, -0.3, 0.46, -0.3);
  paint.lineTo(-0.1, -0.3);
  paint.closePath();
  paint.fill();
  paint.strokeStyle = colors.edge;
  paint.lineWidth = 0.006;
  paint.stroke();
  inside(paint, () => {
    soft(paint, 0.2, -0.428, 0.34, 0.016, mix(colors.light, WHITE, 0.4), 0.5 * colors.brightness);
    soft(paint, 0.46, -0.37, 0.05, 0.05, colors.light, 0.3 * colors.brightness);
    soft(paint, 0.05, -0.33, 0.12, 0.018, colors.light, 0.16 * colors.brightness);
  });
  // The keys, with a cheek of wood on either side.
  paint.fillStyle = css(ebony);
  paint.beginPath();
  paint.roundRect(KEYS.from - 0.02, KEYS.y - 0.004, KEYS.to - KEYS.from + 0.026, 0.066, 0.008);
  paint.fill();
  const width = (KEYS.to - KEYS.from) / KEYS.count;
  paint.fillStyle = colors.ivory;
  paint.fillRect(KEYS.from, KEYS.y, KEYS.to - KEYS.from, 0.022);
  paint.fillStyle = colors.black;
  for (let key = 1; key < KEYS.count; key += 1) {
    const x = KEYS.from + width * key;
    paint.fillRect(x - 0.0005, KEYS.y, 0.001, 0.022);
    if (BLACK_KEYS.has((key - 1) % 7)) paint.fillRect(x - width * 0.3, KEYS.y, width * 0.6, 0.013);
  }
  // Notes on their stand.
  paint.fillStyle = colors.ivory;
  paint.beginPath();
  paint.moveTo(-0.072, -0.44);
  paint.lineTo(-0.042, -0.54);
  paint.lineTo(0.033, -0.54);
  paint.lineTo(0.003, -0.44);
  paint.closePath();
  paint.fill();
  paint.strokeStyle = colors.black;
  paint.lineWidth = 0.0012;
  paint.beginPath();
  for (let line = 1; line < 8; line += 1) {
    const [x, y] = [-0.042 - line * 0.0036, -0.54 + line * 0.012];
    paint.moveTo(x + 0.008, y);
    paint.lineTo(x + 0.066, y);
  }
  paint.stroke();
}

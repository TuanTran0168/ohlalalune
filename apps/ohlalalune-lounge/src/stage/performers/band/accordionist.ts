import { type Color, css, mix, WHITE } from "@/stage/drawing/color";
import { FULL_TURN } from "@/stage/drawing/numbers";
import { inside, soft } from "@/stage/performers/modelling";

import { lacquer, rod } from "./gear";
import { clothOf } from "./light";
import { drawArm, drawPerson, drawStandingLegs } from "./musician";
import type { Body, Musician, Playing } from "./playing";

const BODY: Body = { hips: [0, -0.4], shoulders: [0, -0.745], half: 0.102, facing: -1 };
/** Mother-of-pearl, as on the stages of the world. */
const PEARL: Color = [186, 32, 46];
const LEATHER: Color = [74, 30, 34];
const TOP = -0.69;
const HEIGHT = 0.25;
/** From left to right: the keys, their case, the bellows, and the case of the basses. */
const KEYS = { from: -0.148, width: 0.036 } as const;
const CASE = { from: -0.112, width: 0.062 } as const;
const BELLOWS = { from: -0.05, closed: 0.052, opens: 0.062, folds: 9 } as const;
const BASSES = { width: 0.058, rows: 7, columns: 3 } as const;
const WHITE_KEYS = 12;
/** Black keys stand in groups of two and three. */
const BLACK_KEYS = new Set([1, 2, 4, 5, 6, 8, 9, 11]);
/** The bellows open for four beats, and close for four. */
const BEATS_IN_BREATH = 8;
const BASS_LEAN = 0.07;

/** Stands with an accordion on both shoulders, and lets it breathe. */
export function drawAccordionist(playing: Playing, musician: Musician): void {
  const { beat, colors, groove, nod, paint } = playing;
  const breath = (0.5 - 0.5 * Math.cos((beat / BEATS_IN_BREATH) * FULL_TURN)) * groove;
  const opened = BELLOWS.closed + BELLOWS.opens * breath;
  drawStandingLegs(playing, BODY.hips, 0.056);
  drawPerson(playing, BODY, musician);
  for (const side of [-1, 1]) {
    rod(
      paint,
      [
        [side * 0.062, BODY.shoulders[1] - 0.012],
        [side * 0.074, TOP + 0.05],
      ],
      0.016,
      colors.black,
    );
  }
  paint.save();
  paint.translate(nod * 0.5, 0);
  drawKeyboard(playing);
  drawCase(playing, CASE.from, CASE.width);
  drawGrille(playing);
  drawBellows(playing, opened);
  paint.translate(BELLOWS.from + opened, 0);
  // The far side hangs from the hand, so it leans out while it opens.
  paint.rotate(BASS_LEAN * breath);
  drawCase(playing, 0, BASSES.width);
  drawButtons(playing);
  paint.restore();
  const run = Math.sin(beat * Math.PI) * 0.035 * groove;
  drawArm(playing, BODY, musician, -1, [-0.158, -0.55 + run], { elbow: "out", seen: 0.96 });
  drawArm(playing, BODY, musician, 1, [BELLOWS.from + opened + BASSES.width - 0.008, -0.535], { elbow: "out", seen: 0.96 });
}

function drawCase({ colors, paint }: Playing, x: number, width: number): void {
  paint.fillStyle = lacquer(paint, colors, PEARL, x - 0.01, x + width + 0.02);
  paint.beginPath();
  paint.roundRect(x, TOP, width, HEIGHT, 0.012);
  paint.fill();
  const { bright, shade } = clothOf(colors, PEARL);
  inside(paint, () => {
    // Pearl has clouds in it.
    for (const [across, down] of [
      [0.2, 0.16],
      [0.75, 0.38],
      [0.3, 0.62],
      [0.8, 0.86],
    ] as const) {
      soft(paint, x + width * across, TOP + HEIGHT * down, 0.022, 0.03, mix(bright, WHITE, 0.45 * colors.brightness), 0.45);
    }
    soft(paint, x + width * 0.5, TOP + HEIGHT, width, 0.05, shade, 0.7);
  });
  paint.strokeStyle = colors.chrome;
  paint.lineWidth = 0.0024;
  paint.beginPath();
  paint.roundRect(x + 0.003, TOP + 0.003, width - 0.006, HEIGHT - 0.006, 0.01);
  paint.stroke();
}

/** The sound comes out between these bars. */
function drawGrille({ colors, paint }: Playing): void {
  paint.strokeStyle = colors.chrome;
  paint.lineWidth = 0.004;
  paint.lineCap = "round";
  paint.beginPath();
  for (let bar = 0; bar < 6; bar += 1) {
    const y = TOP + 0.045 + bar * 0.032;
    paint.moveTo(CASE.from + 0.014, y + 0.008);
    paint.lineTo(CASE.from + CASE.width - 0.014, y);
  }
  paint.stroke();
}

function drawKeyboard({ colors, paint }: Playing): void {
  const { from, width } = KEYS;
  const [top, height] = [TOP + 0.012, HEIGHT - 0.024];
  const step = height / WHITE_KEYS;
  paint.fillStyle = colors.ivory;
  paint.beginPath();
  paint.roundRect(from, top, width + 0.004, height, 0.004);
  paint.fill();
  paint.fillStyle = colors.black;
  for (let key = 1; key < WHITE_KEYS; key += 1) {
    paint.fillRect(from, top + key * step - 0.0006, width, 0.0012);
    if (BLACK_KEYS.has(key)) paint.fillRect(from + width * 0.42, top + key * step - step * 0.3, width * 0.62, step * 0.6);
  }
}

function drawBellows({ colors, paint }: Playing, opened: number): void {
  const { bright, shade } = clothOf(colors, LEATHER);
  const { folds, from } = BELLOWS;
  const step = opened / folds;
  for (let pleat = 0; pleat < folds; pleat += 1) {
    const x = from + pleat * step;
    const ridge = paint.createLinearGradient(x, 0, x + step, 0);
    ridge.addColorStop(0, css(shade));
    ridge.addColorStop(0.5, css(mix(bright, WHITE, 0.16 * colors.brightness)));
    ridge.addColorStop(1, css(shade));
    paint.fillStyle = ridge;
    paint.fillRect(x, TOP + 0.008, step + 0.0006, HEIGHT - 0.016);
  }
  // Metal corners on every pleat.
  paint.fillStyle = colors.chrome;
  for (let pleat = 0; pleat < folds; pleat += 1) {
    const x = from + (pleat + 0.3) * step;
    paint.fillRect(x, TOP + 0.007, step * 0.4, 0.009);
    paint.fillRect(x, TOP + HEIGHT - 0.016, step * 0.4, 0.009);
  }
}

function drawButtons({ colors, paint }: Playing): void {
  paint.fillStyle = colors.ivory;
  paint.beginPath();
  for (let row = 0; row < BASSES.rows; row += 1) {
    for (let column = 0; column < BASSES.columns; column += 1) {
      const [x, y] = [0.014 + column * 0.0135, TOP + 0.04 + row * 0.027 + column * 0.006];
      paint.moveTo(x + 0.0036, y);
      paint.arc(x, y, 0.0036, 0, FULL_TURN);
    }
  }
  paint.fill();
}

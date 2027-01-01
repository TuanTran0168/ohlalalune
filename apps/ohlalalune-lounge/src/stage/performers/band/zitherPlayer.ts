import { type Color, css, mix, WHITE } from "@/stage/drawing/color";
import { FULL_TURN, type Point } from "@/stage/drawing/numbers";
import { fold, inside, soft } from "@/stage/performers/modelling";

import { rod } from "./gear";
import { clothOf } from "./light";
import { drawArm, drawLap, drawLeg, drawPerson } from "./musician";
import { type Body, type Musician, type Playing, sleeveOf } from "./playing";
import { strokeAt } from "./strokes";

const BODY: Body = { hips: [0, -0.3], shoulders: [0, -0.63], half: 0.088, facing: -1 };
const PAULOWNIA: Color = [206, 142, 76];
const ROSEWOOD: Color = [92, 36, 28];
/** The board as the tables see it: its far edge and its near edge, from the right hand to the left. */
const BOARD = { left: -0.34, right: 0.36, far: [-0.448, -0.412], near: [-0.378, -0.358] } as const;
const SIDE = 0.03;
const STRINGS = 16;
/** One small bridge holds up every string, in a long slanted row. */
const BRIDGES = { from: -0.16, to: 0.2 } as const;
const FLOWERS = [-0.26, -0.12, 0.02, 0.16, 0.28] as const;
const STAND = [-0.24, 0.25] as const;

const edgeAt = ([left, right]: readonly [number, number], x: number): number =>
  left + ((right - left) * (x - BOARD.left)) / (BOARD.right - BOARD.left);

/** Sits behind a dan tranh: one hand plucks, and the other bends the strings. */
export function drawZitherPlayer(playing: Playing, musician: Musician): void {
  const { beat, colors, groove, nod, paint } = playing;
  for (const x of STAND) {
    for (const side of [-1, 1]) {
      rod(
        paint,
        [
          [x - side * 0.03, -0.36],
          [x + side * 0.05, -0.006],
        ],
        0.0125,
        colors.darkWood,
      );
    }
  }
  drawPerson(playing, BODY, musician);
  drawLap(playing, BODY);
  for (const side of [-1, 1] as const) {
    drawLeg(
      playing,
      [
        [side * 0.04, -0.3],
        [side * 0.085, -0.24],
        [side * 0.07, -0.026],
      ],
      side,
    );
  }
  drawSkirt(playing, musician);
  drawBoard(playing);
  const plucked = strokeAt(beat, 0.5) * groove;
  const wandering = Math.sin(beat * Math.PI * 0.25) * 0.02 * groove;
  const bending = strokeAt(beat, 2, 1) * 0.012 * groove;
  drawArm(playing, BODY, musician, -1, [-0.135 + wandering, -0.455 + plucked * 0.016 + nod * 0.3], { elbow: "out" });
  drawArm(playing, BODY, musician, 1, [0.125 - wandering, -0.448 + bending + nod * 0.3], { elbow: "out" });
}

/** The front of the ao dai lies over the knees and falls to the shins. */
function drawSkirt({ colors, paint }: Playing, musician: Musician): void {
  const { bright, shade } = sleeveOf(colors, musician);
  paint.fillStyle = css(mix(shade, bright, 0.74));
  paint.beginPath();
  paint.moveTo(-0.08, -0.375);
  paint.bezierCurveTo(-0.11, -0.24, -0.088, -0.16, -0.084, -0.085);
  paint.quadraticCurveTo(0, -0.066, 0.084, -0.085);
  paint.bezierCurveTo(0.088, -0.16, 0.11, -0.24, 0.08, -0.375);
  paint.closePath();
  paint.fill();
  inside(paint, () => {
    soft(paint, 0, -0.33, 0.12, 0.07, shade, 0.9);
    soft(paint, 0.085, -0.18, 0.04, 0.12, shade, 0.8);
    fold(paint, shade, 0.005, 0.7, () => {
      for (const x of [-0.035, 0.01, 0.045]) {
        paint.moveTo(x * 0.8, -0.26);
        paint.quadraticCurveTo(x, -0.18, x * 1.3, -0.08);
      }
    });
  });
}

function drawBoard({ colors, paint }: Playing): void {
  const { far, left, near, right } = BOARD;
  const wood = clothOf(colors, PAULOWNIA);
  const frame = clothOf(colors, ROSEWOOD);
  // The side that the tables see, with flowers of mother-of-pearl.
  paint.fillStyle = css(mix(frame.shade, frame.bright, 0.85));
  paint.beginPath();
  paint.moveTo(left, near[0]);
  paint.lineTo(right, near[1]);
  paint.lineTo(right - 0.004, near[1] + SIDE * 0.8);
  paint.lineTo(left + 0.004, near[0] + SIDE);
  paint.closePath();
  paint.fill();
  paint.fillStyle = colors.ivory;
  paint.beginPath();
  for (const x of FLOWERS) {
    const y = edgeAt(near, x) + SIDE * 0.48;
    for (let petal = 0; petal < 5; petal += 1) {
      const angle = (petal / 5) * FULL_TURN;
      const [petalX, petalY] = [x + Math.cos(angle) * 0.0052, y + Math.sin(angle) * 0.0044];
      paint.moveTo(petalX + 0.0032, petalY);
      paint.arc(petalX, petalY, 0.0032, 0, FULL_TURN);
    }
    paint.moveTo(x + 0.034, y + 0.0015);
    paint.ellipse(x + 0.024, y + 0.0015, 0.0095, 0.0017, 0.2, 0, FULL_TURN);
  }
  paint.fill();
  // The top is arched, so the lamps lie along its middle.
  const top = paint.createLinearGradient(0, far[0], 0, near[0]);
  top.addColorStop(0, css(mix(wood.shade, wood.bright, 0.6)));
  top.addColorStop(0.45, css(mix(wood.bright, WHITE, 0.24 * colors.brightness)));
  top.addColorStop(1, css(mix(wood.shade, wood.bright, 0.72)));
  paint.fillStyle = top;
  paint.beginPath();
  paint.moveTo(left, near[0]);
  paint.quadraticCurveTo(left - 0.02, (near[0] + far[0]) / 2, left + 0.012, far[0]);
  paint.lineTo(right - 0.01, far[1]);
  paint.quadraticCurveTo(right + 0.014, (near[1] + far[1]) / 2, right, near[1]);
  paint.closePath();
  paint.fill();
  inside(paint, () => {
    paint.fillStyle = css(mix(frame.shade, frame.bright, 0.9));
    paint.fillRect(left - 0.03, -0.46, 0.075, 0.12);
    paint.fillRect(right - 0.04, -0.46, 0.07, 0.12);
  });
  drawStrings(colors.chrome, colors.black, paint);
}

function drawStrings(steel: string, dark: string, paint: Playing["paint"]): void {
  const { far, left, near, right } = BOARD;
  const at = (x: number, string: number): Point => {
    const share = 0.1 + (string / (STRINGS - 1)) * 0.78;
    const [back, front] = [edgeAt(far, x), edgeAt(near, x)];
    return [x, back + (front - back) * share];
  };
  paint.strokeStyle = steel;
  paint.lineWidth = 0.0011;
  paint.beginPath();
  for (let string = 0; string < STRINGS; string += 1) {
    const bridge = at(BRIDGES.to - ((BRIDGES.to - BRIDGES.from) * string) / (STRINGS - 1), string);
    paint.moveTo(...at(left + 0.045, string));
    paint.lineTo(bridge[0], bridge[1] - 0.009);
    paint.lineTo(...at(right - 0.04, string));
  }
  paint.stroke();
  paint.fillStyle = dark;
  paint.beginPath();
  for (let string = 0; string < STRINGS; string += 1) {
    const [x, y] = at(BRIDGES.to - ((BRIDGES.to - BRIDGES.from) * string) / (STRINGS - 1), string);
    paint.moveTo(x, y - 0.0115);
    paint.lineTo(x + 0.0055, y + 0.001);
    paint.lineTo(x - 0.0055, y + 0.001);
    paint.closePath();
  }
  paint.fill();
}

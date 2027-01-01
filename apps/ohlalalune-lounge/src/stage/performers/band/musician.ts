/** What every musician has in common: a head, and a body that holds together. */
import type { Paint } from "@/stage/drawing/brush";
import { type Color, css, mix } from "@/stage/drawing/color";
import type { Point } from "@/stage/drawing/numbers";
import { drawFace, drawNeck, type Head } from "@/stage/performers/face";
import { cutOff, elbowAt, type ElbowPlace, roundLimb } from "@/stage/performers/limbs";
import { soft } from "@/stage/performers/modelling";

import { oval } from "./gear";
import { type BandColors, underLamps } from "./light";
import { type Body, type Musician, type Outfit, type Playing, sleeveOf, topOf } from "./playing";
import { lookAt } from "./strokes";
import { drawTorso } from "./torso";

const CREASES = [0.38, 0.62] as const;
/** From the middle of the shoulders up to the middle of the head, and how far a head that looks aside is in front. */
const HEAD_ABOVE = 0.107;
const HEAD_AHEAD = 0.01;
/** From the middle of a head to the top of its neck. */
const NECK_BELOW = 0.078;
const HEAD_SCALE = 0.9;
/** How far eyes are open that look at the instrument, and at the singer. */
const GAZE = { down: 0.18, up: 0.8 };
/** How much further than the shoulders the head goes with a nod. */
const HEAD_NODS = { aside: 0.3, down: 0.35 };
/** Half of the neck where it goes into the collar, as a share of half the shoulders. */
const NECK_SHARE = 0.26;
const FLOWER: Color = [236, 214, 204];

/** Somebody from the hips up, without the arms: an instrument may go between them. */
export function drawPerson(playing: Playing, body: Body, musician: Musician): void {
  const { beat, colors, groove, nod, paint } = playing;
  const { facing, half, shoulders } = body;
  const shoulderX = topOf(body, nod);
  // Eyes on the instrument, and now and then on the singer.
  const lookingUp = groove > 0 ? lookAt(beat) : 0;
  const head: Head = {
    skin: underLamps(colors, musician.skin, 0.18),
    skinShade: underLamps(colors, musician.skinShade, 0.14),
    hair: underLamps(colors, musician.hair, 0.04),
    light: colors.light,
    flower: underLamps(colors, FLOWER, 0.1),
    energy: 0,
    gaze: GAZE.down + (GAZE.up - GAZE.down) * lookingUp,
  };
  // The head sits on the shoulders: it goes where they go, and a little further.
  const ahead = HEAD_AHEAD * facing + nod * HEAD_NODS.aside * (facing || 1);
  const headY = shoulders[1] - HEAD_ABOVE + NECK_BELOW + nod * HEAD_NODS.down;
  const atHead = (tilt: number, draw: () => void) => {
    paint.save();
    paint.translate(shoulderX + ahead, headY);
    paint.rotate(tilt);
    paint.scale(HEAD_SCALE, HEAD_SCALE);
    draw();
    paint.restore();
  };
  const tilt = nod * 3.4 * (facing || 1) + facing * 0.05 * (1 - lookingUp);
  atHead(tilt, () => musician.drawHairBehind?.(paint, head));
  atHead(0, () => drawNeck(paint, head, musician.look, { x: -ahead / HEAD_SCALE, half: (half * NECK_SHARE) / HEAD_SCALE }));
  drawTorso(playing, body, musician);
  atHead(tilt, () => {
    drawFace(paint, head, musician.look, facing);
    musician.drawHair(paint, head);
  });
}

/** The two bones of an arm, and how wide its sleeve is. Everybody has the same. */
export const ARM_BONES = [0.158, 0.148] as const;
const ARM_WIDTH = 0.05;
/** Where the arm is fixed: inside the shoulder, so that no gap can open. */
const SHOULDER = { across: 0.83, below: 0.034 } as const;

export const shoulderOf = (body: Body, nod: number, side: -1 | 1): Point => [
  topOf(body, nod) + side * body.half * SHOULDER.across,
  body.shoulders[1] + SHOULDER.below,
];

/** How far down each sleeve reaches: 1 is the wrist. */
const SLEEVES: Record<Outfit, number> = {
  jacket: 0.97,
  waistcoat: 0.98,
  shirt: 0.62,
  tee: 0.4,
  turtleneck: 0.97,
  open_jacket: 0.97,
  sleeveless: 0,
  ao_dai: 0.98,
};
const LONG_SLEEVE = 0.9;

/** Where a hand is, and where it points. */
export interface Hand {
  wrist: Point;
  angle: number;
}

export interface Reach {
  elbow?: ElbowPlace;
  /** How long the arm looks. Less than 1 when a part of it points at the tables. */
  seen?: number;
}

/** An arm from its shoulder to this wrist, with a hand at its end. The elbow goes where bones let it. */
export function drawArm(
  playing: Playing,
  body: Body,
  musician: Musician,
  side: -1 | 1,
  wrist: Point,
  { elbow: place, seen = 1 }: Reach = {},
): Hand {
  const { colors, nod, paint } = playing;
  const shoulder = shoulderOf(body, nod, side);
  const elbow = elbowAt(shoulder, wrist, [ARM_BONES[0] * seen, ARM_BONES[1] * seen], side, place);
  const sleeve = SLEEVES[musician.outfit];
  const skin = {
    bright: underLamps(colors, musician.skin, 0.2),
    shade: underLamps(colors, musician.skinShade, 0.14),
  };
  const joints = [shoulder, elbow, wrist] as const;
  const isLong = sleeve > LONG_SLEEVE;
  if (!isLong) roundLimb(paint, joints, { ...skin, widths: [ARM_WIDTH * 0.84, ARM_WIDTH * 0.74, ARM_WIDTH * 0.54] });
  const held: Hand = { wrist, angle: Math.atan2(wrist[1] - elbow[1], wrist[0] - elbow[0]) };
  drawHand(playing, musician, held);
  // A strip of shirt under the sleeve of a jacket.
  if (musician.outfit === "jacket") {
    const cuff = ARM_WIDTH * 0.72;
    roundLimb(paint, joints, { ...colors.linen, widths: [cuff, cuff, cuff] });
  }
  if (sleeve === 0) return held;
  roundLimb(paint, cutOff(joints, musician.outfit === "jacket" ? sleeve - 0.04 : sleeve), {
    ...sleeveOf(colors, musician),
    widths: [ARM_WIDTH * 1.08, ARM_WIDTH * 0.96, ARM_WIDTH * (isLong ? 0.78 : 0.98)],
    creases: isLong ? CREASES : [],
  });
  return held;
}

/** From the wrist to the middle of the hand. */
const HAND_AHEAD = 0.014;
const KNUCKLES = [-0.0135, -0.0046, 0.0046, 0.0135] as const;

/** A hand at work: the back of it, and fingers that bend where the arm points. Drawn once more, it closes around a neck. */
export function drawHand({ colors, paint }: Playing, { skin, skinShade }: Musician, { angle, wrist: [x, y] }: Hand): void {
  const [bright, shade] = [underLamps(colors, skin, 0.2), underLamps(colors, skinShade, 0.14)];
  paint.save();
  paint.translate(x, y);
  paint.rotate(angle);
  paint.translate(HAND_AHEAD, 0);
  paint.fillStyle = css(mix(shade, bright, 0.35));
  paint.beginPath();
  paint.roundRect(-0.022, -0.0175, 0.038, 0.035, 0.0145);
  paint.fill();
  soft(paint, -0.003, -0.004, 0.018, 0.014, bright, 0.95);
  paint.lineCap = "round";
  for (const [width, color] of [
    [0.0098, mix(shade, bright, 0.2)],
    [0.0074, bright],
  ] as const) {
    paint.strokeStyle = css(color);
    paint.lineWidth = width;
    paint.beginPath();
    for (const finger of KNUCKLES) {
      paint.moveTo(0.008, finger * 0.9);
      paint.lineTo(0.023 - Math.abs(finger) * 0.3, finger);
    }
    // The thumb.
    paint.moveTo(-0.004, 0.015);
    paint.lineTo(0.012, 0.021);
    paint.stroke();
  }
  paint.restore();
}

/** Shares of a leg where it is widest and where it ends. */
const LEG_WIDTH = 0.066;

/** A leg from the hip over the knee to the ankle, and the shoe under it. */
export function drawLeg(
  { colors, paint }: Playing,
  joints: readonly [Point, Point, Point],
  direction: 1 | -1,
  width = LEG_WIDTH,
): void {
  const [, , [footX, footY]] = joints;
  shoe(paint, footX + direction * 0.008, footY + 0.012, direction, colors);
  roundLimb(paint, joints, {
    ...colors.trousers,
    widths: [width * 1.1, width * 0.96, width * 0.72],
    creases: CREASES,
  });
}

/** Two legs to stand on, drawn before the body that hides where they begin. */
export function drawStandingLegs(playing: Playing, [x, y]: Point, apart = 0.05): void {
  const middle = (y - 0.02) / 2;
  for (const side of [1, -1] as const) {
    const foot = x + side * (apart + 0.012);
    drawLeg(
      playing,
      [
        [x + side * 0.038, y - 0.03],
        [x + side * (apart + 0.004), middle],
        [foot, -0.022],
      ],
      side,
      LEG_WIDTH * 1.08,
    );
  }
}

/** Trousers between the two thighs of somebody who sits. */
export function drawLap({ colors, paint }: Playing, { half, hips: [x, y] }: Body): void {
  const { bright, shade } = colors.trousers;
  oval(paint, x, y, half * 0.8, 0.034, css(mix(shade, bright, 0.35)));
}

function shoe(paint: Paint, x: number, y: number, direction: 1 | -1, { black }: BandColors): void {
  paint.fillStyle = black;
  paint.beginPath();
  paint.moveTo(x - direction * 0.03, y - 0.02);
  paint.bezierCurveTo(x, y - 0.03, x + direction * 0.03, y - 0.02, x + direction * 0.046, y - 0.004);
  paint.quadraticCurveTo(x + direction * 0.046, y + 0.008, x + direction * 0.03, y + 0.008);
  paint.lineTo(x - direction * 0.03, y + 0.008);
  paint.closePath();
  paint.fill();
  soft(paint, x + direction * 0.018, y - 0.012, 0.016, 0.005, [255, 255, 255], 0.22);
}

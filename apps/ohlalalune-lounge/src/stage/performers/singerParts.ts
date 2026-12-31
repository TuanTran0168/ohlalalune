import type { Scene } from "@ohlalalune/contracts";

import type { Paint } from "@/stage/drawing/brush";
import { type Color, css, mix, WHITE } from "@/stage/drawing/color";
import { FULL_TURN } from "@/stage/drawing/numbers";
import type { Frame } from "@/stage/room/frame";

export interface Cloth {
  bright: Color;
  middle: Color;
  shadow: Color;
}

const FLOWER_COLORS: Record<Scene["flowerKey"], Color> = {
  white_lotus: [255, 236, 240],
  red_rose: [190, 34, 56],
  yellow_daisy: [250, 200, 78],
  lavender: [178, 146, 224],
};
const SKIN: Color = [236, 184, 152];
const SKIN_SHADE: Color = [150, 82, 70];
const BLUSH: Color = [226, 104, 96];
const HAIR_COLOR: Color = [30, 14, 18];
export const HAIR = css(HAIR_COLOR);
const FEATURES = "#33141a";
export const NECK_HEIGHT = -0.83;
const SHOULDER_HEIGHT = -0.775;
const MICROPHONE_HAND = { x: 0.052, y: -0.79 } as const;

/** How a singer stands at this moment. Lengths are shares of their height. */
export interface Posture {
  sway: number;
  /** Swings from -1 to 1 while walking, and is 0 otherwise. */
  step: number;
  headTilt: number;
  /** How high the free arm is, from 0 to 1. */
  lift: number;
  /** How far the mouth is open. */
  energy: number;
  light: Color;
  skin: Color;
  /** Skin that the lamps do not reach. */
  skinShade: Color;
  flower: Color;
}

export function postureOf({ isMotionReduced, mood, scene, seconds }: Frame): Posture {
  const { beat, energy, groove, light, walk } = mood;
  const sway = isMotionReduced ? 0 : Math.sin((beat * Math.PI) / 4) * 0.022 * groove;
  return {
    sway,
    step: walk < 1 && !isMotionReduced ? Math.sin(seconds * 6) : 0,
    headTilt: sway * 2 + (isMotionReduced ? 0 : Math.sin(seconds * 0.7) * 0.05),
    lift: groove * (isMotionReduced ? 0.4 : 0.5 + 0.5 * Math.sin((beat * Math.PI) / 8)),
    energy,
    light,
    skin: mix(SKIN, light, 0.18),
    skinShade: mix(SKIN_SHADE, light, 0.14),
    flower: mix(FLOWER_COLORS[scene.flowerKey], light, 0.15),
  };
}

export const underLight = ({ bright, middle, shadow }: Cloth, light: Color): Cloth => ({
  bright: mix(bright, light, 0.22),
  middle: mix(middle, light, 0.26),
  shadow: mix(shadow, light, 0.12),
});

/** Cloth that catches the light in the middle of a body this wide. */
export function drape(paint: Paint, { bright, middle, shadow }: Cloth): CanvasGradient {
  const cloth = paint.createLinearGradient(-0.12, 0, 0.13, 0);
  cloth.addColorStop(0, css(middle, 1));
  cloth.addColorStop(0.38, css(bright, 1));
  cloth.addColorStop(0.7, css(middle, 1));
  cloth.addColorStop(1, css(shadow, 1));
  return cloth;
}

/** Rounded skin: light from the left, shade on the right. */
export function skinTone(paint: Paint, { skin, skinShade }: Posture, half: number): CanvasGradient {
  const tone = paint.createLinearGradient(-half, 0, half, 0);
  tone.addColorStop(0, css(mix(skin, WHITE, 0.08), 1));
  tone.addColorStop(0.45, css(skin, 1));
  tone.addColorStop(1, css(mix(skin, skinShade, 0.6), 1));
  return tone;
}

export interface Look {
  /** Half of the width of the jaw and of the neck. */
  jaw: number;
  neck: number;
  lips: string;
  brow: number;
  lashes: number;
  /** Painted lips, and lashes that turn up at the end. */
  hasMakeUp: boolean;
}

/** Neck, face, eyes and a mouth that sings. The hair belongs to each singer. */
export function drawFace(paint: Paint, posture: Posture, { brow, hasMakeUp, jaw, lashes, lips, neck }: Look): void {
  const { energy, skin, skinShade } = posture;
  paint.fillStyle = css(mix(skin, skinShade, 0.55), 1);
  paint.beginPath();
  paint.moveTo(-neck, -0.045);
  paint.lineTo(neck, -0.045);
  paint.quadraticCurveTo(neck, 0.01, neck * 1.5, 0.022);
  paint.lineTo(-neck * 1.5, 0.022);
  paint.quadraticCurveTo(-neck, 0.01, -neck, -0.045);
  paint.fill();
  // Ears, then the face over them.
  for (const side of [-1, 1]) {
    paint.fillStyle = css(mix(skin, skinShade, side < 0 ? 0.25 : 0.6), 1);
    paint.beginPath();
    paint.ellipse(side * 0.047, -0.066, 0.008, 0.013, 0, 0, FULL_TURN);
    paint.fill();
  }
  paint.fillStyle = skinTone(paint, posture, 0.05);
  paint.beginPath();
  paint.moveTo(-0.046, -0.084);
  paint.bezierCurveTo(-0.048, -0.034, -jaw, -0.004, 0, -0.004);
  paint.bezierCurveTo(jaw, -0.004, 0.048, -0.034, 0.046, -0.084);
  paint.bezierCurveTo(0.045, -0.138, -0.045, -0.138, -0.046, -0.084);
  paint.fill();
  paint.fillStyle = css(BLUSH, 0.2);
  for (const side of [-1, 1]) {
    paint.beginPath();
    paint.ellipse(side * 0.028, -0.05, 0.011, 0.007, 0, 0, FULL_TURN);
    paint.fill();
  }

  // Eyes closed in the song, with the crease of the lid above.
  paint.strokeStyle = FEATURES;
  paint.lineCap = "round";
  paint.lineWidth = lashes;
  paint.beginPath();
  for (const side of [-1, 1]) {
    paint.moveTo(side * 0.011, -0.069);
    paint.quadraticCurveTo(side * 0.021, -0.0605, side * 0.033, -0.07);
    if (hasMakeUp) paint.lineTo(side * 0.036, -0.0725);
  }
  paint.stroke();
  paint.strokeStyle = css(skinShade, 0.6);
  paint.lineWidth = 0.0025;
  paint.beginPath();
  for (const side of [-1, 1]) {
    paint.moveTo(side * 0.013, -0.076);
    paint.quadraticCurveTo(side * 0.022, -0.081, side * 0.032, -0.077);
  }
  paint.moveTo(0.002, -0.072);
  paint.quadraticCurveTo(0.009, -0.054, 0.006, -0.05);
  paint.quadraticCurveTo(0.001, -0.047, -0.004, -0.05);
  paint.stroke();
  paint.strokeStyle = HAIR;
  paint.lineWidth = brow;
  paint.beginPath();
  for (const side of [-1, 1]) {
    paint.moveTo(side * 0.011, -0.088);
    paint.quadraticCurveTo(side * 0.024, -0.096, side * 0.037, -0.088);
  }
  paint.stroke();

  const open = 0.0035 + energy * 0.012;
  paint.fillStyle = lips;
  paint.beginPath();
  paint.ellipse(0, -0.031, hasMakeUp ? 0.013 : 0.012, open + (hasMakeUp ? 0.003 : 0.0015), 0, 0, FULL_TURN);
  paint.fill();
  paint.fillStyle = "#3c0a14";
  paint.beginPath();
  paint.ellipse(0, -0.031, 0.009, open * 0.7, 0, 0, FULL_TURN);
  paint.fill();
}

/** The lamps shine on the crown of the head. */
export function drawHairShine(paint: Paint, light: Color, y: number, width: number): void {
  paint.strokeStyle = css(mix(HAIR_COLOR, light, 0.55), 0.75);
  paint.lineWidth = 0.004;
  paint.lineCap = "round";
  paint.beginPath();
  for (const offset of [0, 0.009]) {
    paint.moveTo(-width, y + 0.012 + offset);
    paint.quadraticCurveTo(-width * 0.3, y - 0.012 + offset, width * 0.45, y - 0.002 + offset);
  }
  paint.stroke();
}

export interface Arms {
  shoulder: number;
  width: number;
  /** How far down the sleeve reaches: 1 is the wrist and 0 no sleeve at all. */
  sleeve: number;
}

/** One arm follows the music, the other holds the microphone. */
export function drawArms(paint: Paint, posture: Posture, { bright, middle }: Cloth, { shoulder, sleeve, width }: Arms): void {
  const { lift, skin, skinShade } = posture;
  type Point = readonly [number, number];
  const arm = (from: Point, elbow: Point, wrist: Point, cloth: Color, bare: Color) => {
    paint.lineCap = "round";
    paint.lineJoin = "round";
    paint.strokeStyle = css(bare, 1);
    paint.lineWidth = width * 0.74;
    paint.beginPath();
    paint.moveTo(...from);
    paint.quadraticCurveTo(...elbow, ...wrist);
    paint.stroke();
    if (sleeve <= 0) return;
    // The first part of the same curve.
    const between = (one: Point, other: Point): Point => [
      one[0] + (other[0] - one[0]) * sleeve,
      one[1] + (other[1] - one[1]) * sleeve,
    ];
    const bend = between(from, elbow);
    paint.strokeStyle = css(cloth, 1);
    paint.lineWidth = width;
    paint.beginPath();
    paint.moveTo(...from);
    paint.quadraticCurveTo(...bend, ...between(bend, between(elbow, wrist)));
    paint.stroke();
  };
  const freeHand: Point = [-0.15 - lift * 0.11, -0.52 - lift * 0.17];
  const freeElbow: Point = [-shoulder - 0.065 - lift * 0.03, -0.63 - lift * 0.05];
  arm([-shoulder, SHOULDER_HEIGHT], freeElbow, freeHand, bright, skin);
  drawOpenHand(paint, freeHand, Math.atan2(freeHand[1] - freeElbow[1], freeHand[0] - freeElbow[0]), skin);

  drawMicrophone(paint);
  const hand: Point = [MICROPHONE_HAND.x, MICROPHONE_HAND.y];
  arm([shoulder, SHOULDER_HEIGHT], [shoulder + 0.105, -0.6], hand, middle, mix(skin, skinShade, 0.35));
  // Fingers closed around the handle.
  paint.fillStyle = css(skin, 1);
  paint.beginPath();
  paint.ellipse(hand[0], hand[1], 0.019, 0.021, -0.4, 0, FULL_TURN);
  paint.fill();
  paint.strokeStyle = css(skinShade, 0.6);
  paint.lineWidth = 0.0028;
  paint.beginPath();
  for (const finger of [-0.008, 0, 0.008]) {
    paint.moveTo(hand[0] - 0.016, hand[1] + finger - 0.003);
    paint.lineTo(hand[0] + 0.002, hand[1] + finger + 0.003);
  }
  paint.stroke();
}

/** A palm and four fingers that point where the arm points. */
function drawOpenHand(paint: Paint, [x, y]: readonly [number, number], angle: number, skin: Color): void {
  paint.save();
  paint.translate(x, y);
  paint.rotate(angle);
  paint.fillStyle = css(skin, 1);
  paint.beginPath();
  paint.ellipse(0.006, 0, 0.018, 0.014, 0, 0, FULL_TURN);
  paint.fill();
  paint.strokeStyle = css(skin, 1);
  paint.lineWidth = 0.0072;
  paint.lineCap = "round";
  paint.beginPath();
  for (const [spread, length] of [
    [-0.42, 0.036],
    [-0.14, 0.043],
    [0.12, 0.041],
    [0.4, 0.034],
    [1.1, 0.024],
  ] as const) {
    paint.moveTo(0.012 + Math.cos(spread) * 0.004, Math.sin(spread) * 0.01);
    paint.lineTo(0.008 + Math.cos(spread) * length, Math.sin(spread) * length * 0.85);
  }
  paint.stroke();
  paint.restore();
}

function drawMicrophone(paint: Paint): void {
  paint.lineCap = "round";
  paint.strokeStyle = "#241a20";
  paint.lineWidth = 0.015;
  paint.beginPath();
  paint.moveTo(MICROPHONE_HAND.x + 0.008, MICROPHONE_HAND.y + 0.028);
  paint.lineTo(0.03, -0.828);
  paint.stroke();
  const mesh = paint.createRadialGradient(0.021, -0.843, 0.001, 0.025, -0.838, 0.017);
  mesh.addColorStop(0, "#fffdf8");
  mesh.addColorStop(0.5, "#b9aeb0");
  mesh.addColorStop(1, "#5c5055");
  paint.fillStyle = mesh;
  paint.beginPath();
  paint.arc(0.025, -0.838, 0.0155, 0, FULL_TURN);
  paint.fill();
}

export function drawBlossom(paint: Paint, x: number, y: number, size: number, color: Color): void {
  paint.fillStyle = css(color, 0.95);
  paint.beginPath();
  for (let petal = 0; petal < 5; petal += 1) {
    const angle = (petal / 5) * FULL_TURN;
    const [petalX, petalY] = [x + Math.cos(angle) * size * 0.6, y + Math.sin(angle) * size * 0.6];
    paint.moveTo(petalX + size * 0.55, petalY);
    paint.arc(petalX, petalY, size * 0.55, 0, FULL_TURN);
  }
  paint.fill();
  paint.fillStyle = "#f6d27a";
  paint.beginPath();
  paint.arc(x, y, size * 0.3, 0, FULL_TURN);
  paint.fill();
}

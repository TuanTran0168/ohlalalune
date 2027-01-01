import type { Scene } from "@ohlalalune/contracts";

import type { Paint } from "@/stage/drawing/brush";
import { type Color, css, mix, WHITE } from "@/stage/drawing/color";
import { clamp, FULL_TURN, type Point } from "@/stage/drawing/numbers";
import { type Mood, SWAY_BEATS } from "@/stage/room/mood";

import type { Complexion, Head } from "./face";
import { type Extent, type Fabric, FABRICS } from "./fabrics";
import { cutOff, roundLimb } from "./limbs";
import { fold, inside, soft } from "./modelling";
import type { FreeArm } from "./singingGestures";

export interface Cloth {
  bright: Color;
  middle: Color;
  shadow: Color;
  /** Plain, where nothing is said. */
  fabric?: Fabric;
}

const FLOWER_COLORS: Record<Scene["flowerKey"], Color> = {
  white_lotus: [255, 236, 240],
  red_rose: [190, 34, 56],
  yellow_daisy: [250, 200, 78],
  lavender: [178, 146, 224],
};
const NECK_HEIGHT = -0.85;
const SHOULDER_HEIGHT = -0.762;
const MICROPHONE_HAND = { x: 0.052, y: -0.808 } as const;

/** What a posture depends on. A portrait has no room around it. */
interface Moment {
  isMotionReduced: boolean;
  seconds: number;
  mood: Pick<Mood, "beat" | "energy" | "groove" | "light" | "walk">;
  scene: Pick<Scene, "flowerKey">;
}

/** How a singer stands at this moment. Lengths are shares of their height. */
export interface Posture extends Head {
  sway: number;
  /** Swings from -1 to 1 while walking, and is 0 otherwise. */
  step: number;
  headTilt: number;
  /** How far the whole body leans, in radians. */
  lean: number;
  /** How far the knees give on the beat, as a share of the height. */
  dip: number;
  freeArm: FreeArm;
}

const SWAY_SIZE = 0.03;
/** Hair takes little of the colour of the lamps; its shine takes the rest. */
const HAIR_UNDER_LIGHT = 0.03;
const LEAN_SIZE = 0.022;
const DIP_SIZE = 0.006;
/** Heads are a little smaller than they are drawn, so that the body is as tall as a grown-up's. */
const HEAD_SCALE = 0.95;

const RESTING_GAZE = 0.72;
const BLINK_EVERY_SECONDS = 4.3;
const BLINK_SECONDS = 0.24;
/** Singers look at the room, and close their eyes for some of the lines. */
function gazeAt(seconds: number): number {
  const open = clamp(0.62 + Math.sin(seconds * 0.43) * 0.9, 0, 0.85);
  // Lids close and open again; they do not jump.
  const blink = (seconds % BLINK_EVERY_SECONDS) / BLINK_SECONDS;
  return blink < 1 ? open * Math.abs(Math.cos(blink * Math.PI)) : open;
}

export function postureOf(
  { isMotionReduced, mood, scene, seconds }: Moment,
  freeArm: FreeArm,
  { hair, liveliness, skin, skinShade }: Complexion & { liveliness: number },
): Posture {
  const { beat, energy, groove, light, walk } = mood;
  const music = isMotionReduced ? 0 : groove * liveliness;
  const side = Math.sin((beat / SWAY_BEATS) * FULL_TURN);
  const sway = side * SWAY_SIZE * music;
  return {
    sway,
    step: walk < 1 && !isMotionReduced ? Math.sin(seconds * 6) : 0,
    headTilt: sway * 2 + (isMotionReduced ? 0 : Math.sin(seconds * 0.7) * 0.05),
    lean: side * LEAN_SIZE * music,
    dip: (0.5 - 0.5 * Math.cos(beat * FULL_TURN)) * DIP_SIZE * music,
    freeArm,
    energy,
    gaze: isMotionReduced ? RESTING_GAZE : gazeAt(seconds),
    light,
    skin: mix(skin, light, 0.18),
    skinShade: mix(skinShade, light, 0.14),
    flower: mix(FLOWER_COLORS[scene.flowerKey], light, 0.15),
    hair: mix(hair, light, HAIR_UNDER_LIGHT),
  };
}

export const underLight = ({ bright, fabric, middle, shadow }: Cloth, light: Color): Cloth => ({
  ...(fabric && { fabric }),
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

/** The hips go along with a part of the sway, and everything that is worn goes with them. */
const HIPS_SWAY = 0.5;
export const hipsOf = ({ sway }: Posture): number => sway * HIPS_SWAY;

/** The neck follows only a part of what the head does. */
export const NECK_TILT = 0.35;

/** Draws from the top of the neck, where the head turns. */
export function atHead(paint: Paint, tilt: number, draw: () => void): void {
  paint.save();
  paint.translate(0, NECK_HEIGHT);
  paint.rotate(tilt);
  paint.scale(HEAD_SCALE, HEAD_SCALE);
  draw();
  paint.restore();
}

/** Makes the shape that was just filled as round as the body in it, and weaves its cloth. */
export function modelBody(paint: Paint, cloth: Cloth, extent: Extent): void {
  const { bright, fabric, shadow } = cloth;
  const { bottom, half, top, waist } = extent;
  const length = bottom - top;
  inside(paint, () => {
    soft(paint, half * 1.05, top + length * 0.5, half * 0.95, length * 0.7, shadow, 0.75);
    soft(paint, -half * 1.15, top + length * 0.6, half * 0.5, length * 0.6, shadow, 0.5);
    soft(paint, -half * 0.45, top + 0.045, half * 0.7, 0.06, mix(bright, WHITE, 0.35), 0.34);
    soft(paint, 0, top + 0.01, half * 0.42, 0.028, shadow, 0.4);
    // Cloth is drawn together at the waist, and pulled from the arms.
    fold(paint, shadow, 0.005, 0.38, () => {
      paint.moveTo(half * 0.85, waist - 0.03);
      paint.quadraticCurveTo(half * 0.3, waist + 0.006, -half * 0.15, waist - 0.004);
      paint.moveTo(-half * 0.85, waist - 0.014);
      paint.quadraticCurveTo(-half * 0.45, waist + 0.016, -half * 0.05, waist + 0.02);
      for (const side of [-1, 1]) {
        paint.moveTo(side * half * 0.95, top + 0.085);
        paint.quadraticCurveTo(side * half * 0.72, top + 0.12, side * half * 0.5, top + 0.125);
      }
    });
    if (fabric) FABRICS[fabric](paint, cloth, extent);
  });
}

export interface Arms {
  shoulder: number;
  width: number;
  /** How far down the sleeve reaches: 1 is the wrist and 0 no sleeve at all. */
  sleeve: number;
}

/** Above this share, a sleeve covers the elbow. */
const LONG_SLEEVE = 0.75;

/** Where the elbow of the arm with the microphone is, from its shoulder. */
const MICROPHONE_ELBOW = { out: 0.046, y: -0.648 } as const;

/** How much of an arm is seen through lace. */
const SEEN_THROUGH = 0.42;
const sleeveCloth = (cloth: Cloth, { skin, skinShade }: Posture): Cloth =>
  cloth.fabric === "lace"
    ? {
        bright: mix(cloth.bright, skin, SEEN_THROUGH),
        middle: mix(cloth.middle, skin, SEEN_THROUGH),
        shadow: mix(cloth.shadow, skinShade, SEEN_THROUGH),
      }
    : cloth;

/** One arm follows the music, the other holds the microphone. */
export function drawArms(paint: Paint, posture: Posture, cloth: Cloth, { shoulder, sleeve, width }: Arms): void {
  const { freeArm, light, skin, skinShade } = posture;
  const { bright, middle, shadow } = sleeveCloth(cloth, posture);
  const bare = { bright: mix(mix(skin, light, 0.2), WHITE, 0.12), shade: mix(skin, skinShade, 0.75) };
  const arm = (from: Point, elbow: Point, wrist: Point, color: Color, isForearmInFront: boolean) => {
    const sleeveJoints = cutOff([from, elbow, wrist], sleeve);
    const cuff = sleeveJoints[2];
    const isShort = sleeve > 0 && sleeve < LONG_SLEEVE;
    const drawBare = () =>
      roundLimb(paint, isShort ? [cuff, elbow, wrist] : [from, elbow, wrist], {
        ...bare,
        widths: [width * (isShort ? 0.8 : 0.86), width * 0.74, width * 0.52],
      });
    const creases = isShort ? [0.62, 0.84] : [0.36, 0.64, 0.93];
    const drawSleeve = () =>
      roundLimb(paint, sleeveJoints, {
        bright: color,
        shade: shadow,
        widths: [width * 1.06, width * 0.95, width * (isShort ? 0.98 : 0.8)],
        creases,
      });
    if (sleeve <= 0) drawBare();
    else for (const draw of isForearmInFront ? [drawSleeve, drawBare] : [drawBare, drawSleeve]) draw();
  };
  const freeHand = freeArm.hand;
  const freeElbow: Point = [-shoulder - freeArm.elbow[0], freeArm.elbow[1]];
  drawOpenHand(paint, freeHand, Math.atan2(freeHand[1] - freeElbow[1], freeHand[0] - freeElbow[0]), posture);
  arm([-shoulder, SHOULDER_HEIGHT], freeElbow, freeHand, mix(bright, middle, 0.3), false);

  const shoulderCloth = sleeve > 0 ? mix(bright, middle, 0.25) : skin;
  soft(paint, -shoulder + width * 0.42, SHOULDER_HEIGHT + width * 0.02, width * 0.72, width * 0.8, shoulderCloth, 0.95);

  drawMicrophone(paint);
  const hand: Point = [MICROPHONE_HAND.x, MICROPHONE_HAND.y];
  arm(
    [shoulder, SHOULDER_HEIGHT],
    [shoulder + MICROPHONE_ELBOW.out, MICROPHONE_ELBOW.y],
    [hand[0] + 0.006, hand[1] + 0.008],
    middle,
    sleeve < LONG_SLEEVE,
  );
  soft(
    paint,
    shoulder - width * 0.4,
    SHOULDER_HEIGHT,
    width * 0.7,
    width * 0.7,
    mix(shoulderCloth, sleeve > 0 ? shadow : skinShade, 0.25),
    0.8,
  );
  drawFist(paint, hand, posture);
}

/** Fingers closed around the handle. */
function drawFist(paint: Paint, [x, y]: Point, { light, skin, skinShade }: Posture): void {
  paint.fillStyle = css(mix(skin, skinShade, 0.45), 1);
  paint.beginPath();
  paint.ellipse(x + 0.003, y + 0.001, 0.0165, 0.019, -0.4, 0, FULL_TURN);
  paint.fill();
  paint.lineCap = "round";
  for (const [color, width, lift] of [
    [mix(skin, skinShade, 0.8), 0.0086, 0.0006],
    [skin, 0.0068, 0],
    [mix(mix(skin, light, 0.3), WHITE, 0.2), 0.0022, -0.0014],
  ] as const) {
    paint.strokeStyle = css(color, 1);
    paint.lineWidth = width;
    paint.beginPath();
    for (const finger of [-0.0125, -0.0045, 0.0035, 0.011]) {
      paint.moveTo(x - 0.0115, y + finger - 0.003 + lift);
      paint.quadraticCurveTo(x - 0.002, y + finger - 0.0035 + lift, x + 0.005, y + finger + 0.002 + lift);
    }
    paint.stroke();
  }
}

/** How far each finger is spread, and how long it is. The last one is the thumb. */
const FINGERS = [
  [-0.3, 0.034],
  [-0.1, 0.04],
  [0.1, 0.039],
  [0.3, 0.032],
  [1.05, 0.023],
] as const;

/** A palm and fingers that point where the arm points. */
function drawOpenHand(paint: Paint, [x, y]: Point, angle: number, { light, skin, skinShade }: Posture): void {
  paint.save();
  paint.translate(x, y);
  paint.rotate(angle);
  paint.lineCap = "round";
  const fingers = () => {
    paint.beginPath();
    for (const [spread, length] of FINGERS) {
      const [reachX, reachY] = [Math.cos(spread) * length, Math.sin(spread) * length * 0.8];
      paint.moveTo(0.01 + Math.cos(spread) * 0.004, Math.sin(spread) * 0.011);
      paint.quadraticCurveTo(0.01 + reachX * 0.55, reachY * 0.9, 0.008 + reachX, reachY + 0.0022);
    }
    paint.stroke();
  };
  paint.strokeStyle = css(mix(skin, skinShade, 0.7), 1);
  paint.lineWidth = 0.0076;
  fingers();
  paint.fillStyle = css(mix(skin, skinShade, 0.25), 1);
  paint.beginPath();
  paint.ellipse(0.005, 0, 0.0165, 0.0118, 0, 0, FULL_TURN);
  paint.fill();
  paint.strokeStyle = css(mix(mix(skin, light, 0.15), WHITE, 0.06), 1);
  paint.lineWidth = 0.0052;
  fingers();
  soft(paint, 0.004, -0.002, 0.014, 0.009, mix(skin, light, 0.3), 0.7);
  paint.restore();
}

function drawMicrophone(paint: Paint): void {
  paint.lineCap = "round";
  paint.strokeStyle = "#241a20";
  paint.lineWidth = 0.015;
  paint.beginPath();
  paint.moveTo(MICROPHONE_HAND.x + 0.008, MICROPHONE_HAND.y + 0.028);
  paint.lineTo(0.03, -0.846);
  paint.stroke();
  const mesh = paint.createRadialGradient(0.021, -0.861, 0.001, 0.025, -0.856, 0.017);
  mesh.addColorStop(0, "#fffdf8");
  mesh.addColorStop(0.5, "#b9aeb0");
  mesh.addColorStop(1, "#5c5055");
  paint.fillStyle = mesh;
  paint.beginPath();
  paint.arc(0.025, -0.856, 0.0155, 0, FULL_TURN);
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

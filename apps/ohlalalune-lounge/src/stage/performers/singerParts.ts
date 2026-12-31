import type { Scene } from "@ohlalalune/contracts";

import { type Color, css, mix } from "@/stage/drawing/color";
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
const SKIN: Color = [232, 178, 146];
export const HAIR = "#1a0b0e";
const FEATURES = "#3a161a";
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
    skin: mix(SKIN, light, 0.25),
    flower: mix(FLOWER_COLORS[scene.flowerKey], light, 0.15),
  };
}

export const underLight = ({ bright, middle, shadow }: Cloth, light: Color): Cloth => ({
  bright: mix(bright, light, 0.28),
  middle: mix(middle, light, 0.3),
  shadow: mix(shadow, light, 0.12),
});

/** Cloth that catches the light in the middle of a body this wide. */
export function drape(paint: CanvasRenderingContext2D, { bright, middle, shadow }: Cloth): CanvasGradient {
  const cloth = paint.createLinearGradient(-0.12, 0, 0.13, 0);
  cloth.addColorStop(0, css(middle, 1));
  cloth.addColorStop(0.38, css(bright, 1));
  cloth.addColorStop(0.7, css(middle, 1));
  cloth.addColorStop(1, css(shadow, 1));
  return cloth;
}

/** Neck, face, eyes and a mouth that sings. The hair belongs to each singer. */
export function drawFace(
  paint: CanvasRenderingContext2D,
  { energy, skin }: Posture,
  shadow: Color,
  { jaw, lips, neck }: { jaw: number; lips: string; neck: number },
): void {
  paint.fillStyle = css(mix(skin, shadow, 0.35), 1);
  paint.fillRect(-neck, -0.045, neck * 2, 0.06);
  const face = paint.createLinearGradient(-0.05, 0, 0.05, 0);
  face.addColorStop(0, css(skin, 1));
  face.addColorStop(1, css(mix(skin, shadow, 0.55), 1));
  paint.fillStyle = face;
  paint.beginPath();
  paint.moveTo(-0.046, -0.08);
  paint.bezierCurveTo(-0.048, -0.03, -jaw, -0.006, 0, -0.006);
  paint.bezierCurveTo(jaw, -0.006, 0.048, -0.03, 0.046, -0.08);
  paint.bezierCurveTo(0.045, -0.135, -0.045, -0.135, -0.046, -0.08);
  paint.fill();
  paint.strokeStyle = FEATURES;
  paint.lineWidth = 0.005;
  paint.lineCap = "round";
  paint.beginPath();
  paint.moveTo(-0.03, -0.066);
  paint.quadraticCurveTo(-0.02, -0.059, -0.01, -0.066);
  paint.moveTo(0.01, -0.066);
  paint.quadraticCurveTo(0.02, -0.059, 0.03, -0.066);
  paint.stroke();
  paint.fillStyle = lips;
  paint.beginPath();
  paint.ellipse(0, -0.032, 0.011, 0.004 + energy * 0.012, 0, 0, FULL_TURN);
  paint.fill();
}

/** One arm follows the music, the other holds the microphone. */
export function drawArms(
  paint: CanvasRenderingContext2D,
  { lift, skin }: Posture,
  { bright, middle }: Cloth,
  { shoulder, width }: { shoulder: number; width: number },
): void {
  const arm = (shoulderX: number, elbowX: number, elbowY: number, handX: number, handY: number, color: Color) => {
    paint.strokeStyle = css(color, 1);
    paint.lineCap = "round";
    paint.lineJoin = "round";
    paint.lineWidth = width;
    paint.beginPath();
    paint.moveTo(shoulderX, SHOULDER_HEIGHT);
    paint.quadraticCurveTo(elbowX, elbowY, handX, handY);
    paint.stroke();
    paint.fillStyle = css(skin, 1);
    paint.beginPath();
    paint.arc(handX, handY, 0.018, 0, FULL_TURN);
    paint.fill();
  };
  arm(-shoulder, -shoulder - 0.065 - lift * 0.03, -0.63 - lift * 0.05, -0.15 - lift * 0.11, -0.52 - lift * 0.17, bright);
  paint.strokeStyle = "#20151a";
  paint.lineWidth = 0.014;
  paint.beginPath();
  paint.moveTo(MICROPHONE_HAND.x, MICROPHONE_HAND.y);
  paint.lineTo(0.032, -0.832);
  paint.stroke();
  paint.fillStyle = "#d8c8bd";
  paint.beginPath();
  paint.arc(0.03, -0.84, 0.013, 0, FULL_TURN);
  paint.fill();
  arm(shoulder, shoulder + 0.105, -0.6, MICROPHONE_HAND.x, MICROPHONE_HAND.y, middle);
}

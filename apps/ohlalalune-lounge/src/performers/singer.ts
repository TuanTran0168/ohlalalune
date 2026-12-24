import type { Scene } from "@ohlalalune/contracts";

import { type Color, css, mix } from "@/drawing/color";
import { FULL_TURN } from "@/drawing/numbers";
import type { Frame } from "@/room/frame";

interface Costume {
  bright: Color;
  middle: Color;
  shadow: Color;
  /** A gown reaches the floor; an ao dai shows the trousers. */
  isGown: boolean;
}

const COSTUMES: Record<Scene["costumeKey"], Costume> = {
  ivory_ao_dai: { bright: [247, 227, 207], middle: [150, 104, 92], shadow: [58, 28, 34], isGown: false },
  crimson_ao_dai: { bright: [214, 62, 74], middle: [128, 26, 42], shadow: [54, 10, 22], isGown: false },
  midnight_gown: { bright: [70, 82, 162], middle: [32, 36, 88], shadow: [16, 16, 44], isGown: true },
  emerald_gown: { bright: [84, 178, 140], middle: [26, 96, 78], shadow: [8, 40, 36], isGown: true },
};

const FLOWER_COLORS: Record<Scene["flowerKey"], Color> = {
  white_lotus: [255, 236, 240],
  red_rose: [190, 34, 56],
  yellow_daisy: [250, 200, 78],
  lavender: [178, 146, 224],
};

const EMBROIDERY = [
  [-0.045, -0.2, 0.014],
  [-0.02, -0.25, 0.011],
  [-0.052, -0.29, 0.009],
  [-0.02, -0.15, 0.012],
  [0.045, -0.72, 0.011],
  [0.06, -0.69, 0.008],
] as const;

/** A fictional singer, one unit tall, standing on the point (x, y). */
export function drawSinger(frame: Frame, x: number, y: number, size: number): void {
  const { isMotionReduced, mood, seconds } = frame;
  const { costumeKey, flowerKey } = frame.scene;
  const { paint } = frame.brush;
  const costume = COSTUMES[costumeKey];
  const light = mood.light;
  const level = mood.singer;
  const energy = mood.energy;
  const sway = isMotionReduced ? 0 : Math.sin((mood.beat * Math.PI) / 4) * 0.022 * mood.groove;
  const walking = mood.walk < 1;
  const step = walking && !isMotionReduced ? Math.sin(seconds * 6) : 0;
  const bright = mix(costume.bright, light, 0.28),
    middle = mix(costume.middle, light, 0.3),
    shadow = mix(costume.shadow, light, 0.12);
  const skin = mix([232, 178, 146], light, 0.25);
  paint.save();
  paint.translate(x, y);
  paint.scale(size, size);
  paint.globalAlpha = level;
  const cloth = paint.createLinearGradient(-0.12, 0, 0.13, 0);
  cloth.addColorStop(0, css(middle, 1));
  cloth.addColorStop(0.38, css(bright, 1));
  cloth.addColorStop(0.7, css(middle, 1));
  cloth.addColorStop(1, css(shadow, 1));
  const hem = sway * 1.7 + step * 0.012;
  if (!costume.isGown) {
    // Trousers and shoes.
    paint.fillStyle = css(mix(shadow, bright, 0.3), 1);
    paint.beginPath();
    paint.moveTo(-0.07, -0.5);
    paint.bezierCurveTo(-0.1, -0.3, -0.115 + step * 0.02, -0.14, -0.12 + step * 0.03, 0);
    paint.lineTo(-0.012 + step * 0.02, 0);
    paint.lineTo(0, -0.36);
    paint.lineTo(0.02 - step * 0.02, 0);
    paint.lineTo(0.115 - step * 0.03, 0);
    paint.bezierCurveTo(0.115, -0.14, 0.1, -0.3, 0.07, -0.5);
    paint.closePath();
    paint.fill();
  }
  // Rear panel.
  paint.fillStyle = css(shadow, 1);
  paint.beginPath();
  paint.moveTo(-0.076, -0.54);
  paint.bezierCurveTo(-0.12, -0.34, -0.16 + hem, -0.18, -0.15 + hem * 1.5, -0.05);
  paint.lineTo(0.13 + hem, -0.05);
  paint.bezierCurveTo(0.12, -0.2, 0.1, -0.36, 0.076, -0.54);
  paint.closePath();
  paint.fill();
  // Long hair falls behind the shoulders.
  const headTilt = sway * 2 + (isMotionReduced ? 0 : Math.sin(seconds * 0.7) * 0.05);
  paint.save();
  paint.translate(sway * 0.5, -0.83);
  paint.rotate(headTilt);
  paint.fillStyle = "#1a0b0e";
  paint.beginPath();
  paint.moveTo(-0.062, -0.07);
  paint.bezierCurveTo(-0.075, -0.15, 0.075, -0.15, 0.062, -0.07);
  paint.bezierCurveTo(0.075, 0.02, 0.085, 0.09, 0.075, 0.19);
  paint.quadraticCurveTo(0.05, 0.16, 0.035, 0.05);
  paint.lineTo(-0.035, 0.05);
  paint.quadraticCurveTo(-0.05, 0.08, -0.06, 0.1);
  paint.closePath();
  paint.fill();
  paint.restore();
  // Torso and front panel of the ao dai.
  paint.save();
  paint.translate(sway * 0.5, 0);
  paint.fillStyle = cloth;
  paint.beginPath();
  paint.moveTo(-0.03, -0.835);
  paint.bezierCurveTo(-0.05, -0.81, -0.09, -0.805, -0.1, -0.775);
  paint.bezierCurveTo(-0.092, -0.7, -0.06, -0.66, -0.056, -0.6);
  paint.bezierCurveTo(-0.062, -0.55, -0.08, -0.52, -0.08, -0.48);
  paint.bezierCurveTo(-0.09, -0.3, -0.095 + hem, -0.16, -0.1 + hem * 1.3, -0.035);
  paint.quadraticCurveTo(hem, -0.015, 0.085 + hem * 1.3, -0.04);
  paint.bezierCurveTo(0.09 + hem, -0.18, 0.086, -0.32, 0.08, -0.48);
  paint.bezierCurveTo(0.08, -0.52, 0.062, -0.55, 0.056, -0.6);
  paint.bezierCurveTo(0.06, -0.66, 0.092, -0.7, 0.1, -0.775);
  paint.bezierCurveTo(0.09, -0.805, 0.05, -0.81, 0.03, -0.835);
  paint.closePath();
  paint.fill();
  paint.strokeStyle = css(shadow, 0.5);
  paint.lineWidth = 0.006;
  paint.beginPath();
  paint.moveTo(0.02, -0.56);
  paint.bezierCurveTo(0.035, -0.38, 0.03 + hem, -0.2, 0.035 + hem, -0.05);
  paint.moveTo(-0.03, -0.5);
  paint.bezierCurveTo(-0.03, -0.34, -0.045 + hem, -0.2, -0.05 + hem, -0.05);
  paint.stroke();
  // Embroidered flowers.
  paint.fillStyle = css(mix(FLOWER_COLORS[flowerKey], light, 0.15), 0.9);
  for (const [flowerX, flowerY, radius] of EMBROIDERY) {
    paint.beginPath();
    paint.arc(flowerX + hem * 0.7, flowerY, radius, 0, FULL_TURN);
    paint.fill();
  }

  // Neck and head.
  paint.save();
  paint.translate(0, -0.83);
  paint.rotate(headTilt);
  paint.fillStyle = css(mix(skin, shadow, 0.35), 1);
  paint.fillRect(-0.02, -0.045, 0.04, 0.06);
  const face = paint.createLinearGradient(-0.05, 0, 0.05, 0);
  face.addColorStop(0, css(skin, 1));
  face.addColorStop(1, css(mix(skin, shadow, 0.55), 1));
  paint.fillStyle = face;
  paint.beginPath();
  paint.moveTo(-0.046, -0.08);
  paint.bezierCurveTo(-0.048, -0.03, -0.02, -0.006, 0, -0.006);
  paint.bezierCurveTo(0.02, -0.006, 0.048, -0.03, 0.046, -0.08);
  paint.bezierCurveTo(0.045, -0.135, -0.045, -0.135, -0.046, -0.08);
  paint.fill();
  paint.fillStyle = "#1a0b0e";
  paint.beginPath();
  paint.moveTo(-0.052, -0.06);
  paint.bezierCurveTo(-0.06, -0.15, 0.06, -0.15, 0.054, -0.055);
  paint.bezierCurveTo(0.045, -0.09, 0.02, -0.108, -0.012, -0.108);
  paint.bezierCurveTo(-0.03, -0.1, -0.045, -0.085, -0.052, -0.06);
  paint.fill();
  paint.strokeStyle = "#3a161a";
  paint.lineWidth = 0.005;
  paint.lineCap = "round";
  paint.beginPath();
  paint.moveTo(-0.03, -0.066);
  paint.quadraticCurveTo(-0.02, -0.059, -0.01, -0.066);
  paint.moveTo(0.01, -0.066);
  paint.quadraticCurveTo(0.02, -0.059, 0.03, -0.066);
  paint.stroke();
  paint.fillStyle = "#a02438";
  paint.beginPath();
  paint.ellipse(0, -0.032, 0.011, 0.004 + energy * 0.012, 0, 0, FULL_TURN);
  paint.fill();
  paint.restore();

  // Arms.
  const reach = isMotionReduced ? 0.4 : 0.5 + 0.5 * Math.sin((mood.beat * Math.PI) / 8);
  const lift = mood.groove * reach;
  const arm = (shoulderX: number, elbowX: number, elbowY: number, handX: number, handY: number, color: string) => {
    paint.strokeStyle = color;
    paint.lineCap = "round";
    paint.lineJoin = "round";
    paint.lineWidth = 0.04;
    paint.beginPath();
    paint.moveTo(shoulderX, -0.775);
    paint.quadraticCurveTo(elbowX, elbowY, handX, handY);
    paint.stroke();
    paint.fillStyle = css(skin, 1);
    paint.beginPath();
    paint.arc(handX, handY, 0.018, 0, FULL_TURN);
    paint.fill();
  };
  arm(-0.085, -0.15 - lift * 0.03, -0.63 - lift * 0.05, -0.15 - lift * 0.11, -0.52 - lift * 0.17, css(bright, 1));
  paint.strokeStyle = "#20151a";
  paint.lineWidth = 0.014;
  paint.beginPath();
  paint.moveTo(0.052, -0.79);
  paint.lineTo(0.032, -0.832);
  paint.stroke();
  paint.fillStyle = "#d8c8bd";
  paint.beginPath();
  paint.arc(0.03, -0.84, 0.013, 0, FULL_TURN);
  paint.fill();
  arm(0.085, 0.19, -0.6, 0.052, -0.79, css(middle, 1));
  paint.restore();
  paint.restore();
}

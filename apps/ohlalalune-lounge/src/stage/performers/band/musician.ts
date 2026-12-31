/** What every musician has in common: light, clothes, a head and arms. */
import type { Paint } from "@/stage/drawing/brush";
import { type Color, css, mix } from "@/stage/drawing/color";
import { clamp, FULL_TURN } from "@/stage/drawing/numbers";
import type { Frame } from "@/stage/room/frame";

/** The colours of the band in the light of this moment. */
export interface BandColors {
  light: Color;
  suit: string;
  suitShade: string;
  shirt: string;
  edge: string;
  skin: string;
  skinShade: string;
  hair: string;
  wood: string;
  darkWood: string;
  black: string;
  brass: string;
  brassShade: string;
  chrome: string;
  ivory: string;
}

/** What a musician needs to play one moment. Lengths are shares of the singer's height. */
export interface Playing {
  paint: Paint;
  colors: BandColors;
  /** A small nod with the beat. */
  nod: number;
  /** Beats since the song began; stands still for people who asked for less motion. */
  beat: number;
  /** How much the band moves with the music, from 0 to 1. */
  groove: number;
}

export type DrawMusician = (playing: Playing) => void;

type Hair = "short" | "long" | "bun" | "cap";

const DARKEST_LIGHT: Color = [30, 12, 16];
const NOD_SIZE = 0.014;

export function bandColors({ mood }: Frame): BandColors {
  const brightness = clamp(mood.stage * 0.9 + mood.house * 0.3, 0, 1);
  const light = mix(DARKEST_LIGHT, mood.light, brightness);
  /** Its colour in the dark, in full light, and how much of the lamps it takes on. */
  const lit = (dark: Color, bright: Color, tint: number) => css(mix(mix(dark, bright, brightness), light, tint));
  return {
    light,
    suit: lit([22, 14, 18], [52, 42, 54], 0.12),
    suitShade: lit([14, 8, 11], [30, 23, 31], 0.08),
    shirt: lit([64, 50, 50], [226, 214, 202], 0.25),
    edge: css(light, 0.7),
    skin: lit([72, 42, 36], [222, 164, 132], 0.22),
    skinShade: lit([48, 26, 24], [168, 108, 86], 0.18),
    hair: lit([14, 7, 9], [38, 24, 26], 0.08),
    wood: lit([48, 20, 14], [172, 88, 46], 0.18),
    darkWood: lit([32, 13, 11], [104, 46, 28], 0.14),
    black: lit([12, 7, 9], [24, 17, 22], 0.08),
    brass: lit([70, 44, 18], [246, 196, 98], 0.2),
    brassShade: lit([44, 26, 10], [168, 112, 42], 0.15),
    chrome: lit([50, 44, 50], [214, 210, 220], 0.25),
    ivory: lit([80, 66, 60], [250, 242, 230], 0.15),
  };
}

export function playingOf(frame: Frame): Playing {
  const { isMotionReduced, mood } = frame;
  return {
    paint: frame.brush.paint,
    colors: bandColors(frame),
    nod: isMotionReduced ? 0 : Math.sin(mood.beat * Math.PI) * NOD_SIZE * mood.groove,
    beat: isMotionReduced ? 0 : mood.beat,
    groove: isMotionReduced ? 0 : mood.groove,
  };
}

/** 1 at the moment of a stroke, and falling back to 0 until the next one. */
export const strokeAt = (beat: number, everyBeats: number, offset = 0): number => {
  const phase = ((((beat + offset) / everyBeats) % 1) + 1) % 1;
  return (1 - phase) ** 3;
};

export function oval(paint: Paint, x: number, y: number, radiusX: number, radiusY: number, fill: string, turn = 0): void {
  paint.fillStyle = fill;
  paint.beginPath();
  paint.ellipse(x, y, radiusX, radiusY, turn, 0, FULL_TURN);
  paint.fill();
}

/** A sleeve or a leg through these points. */
export function limb(paint: Paint, points: readonly (readonly [number, number])[], width: number, color: string): void {
  paint.strokeStyle = color;
  paint.lineWidth = width;
  paint.lineCap = "round";
  paint.lineJoin = "round";
  paint.beginPath();
  points.forEach(([x, y], index) => (index ? paint.lineTo(x, y) : paint.moveTo(x, y)));
  paint.stroke();
}

export function hand(paint: Paint, x: number, y: number, { skin }: BandColors): void {
  oval(paint, x, y, 0.02, 0.017, skin);
}

export function shoe(paint: Paint, x: number, y: number, direction: 1 | -1, { black }: BandColors): void {
  oval(paint, x + direction * 0.014, y, 0.038, 0.013, black);
}

/** A head on its neck, turned a little to one side: `facing` is -1, 0 or 1. */
export function drawHead({ paint, colors, nod }: Playing, x: number, y: number, facing: -1 | 0 | 1, hair: Hair): void {
  paint.save();
  paint.translate(x + nod * 1.6 * (facing || 1), y + nod);
  paint.rotate(nod * 3 * (facing || 1));
  paint.fillStyle = colors.skinShade;
  paint.fillRect(-0.018, 0.02, 0.036, 0.06);
  if (hair === "long") {
    // Beside the face and over the shoulders, never under the chin.
    for (const side of [-1, 1])
      limb(
        paint,
        [
          [side * 0.04, -0.02],
          [side * 0.049, 0.05],
          [side * 0.044, 0.105],
        ],
        0.026,
        colors.hair,
      );
  }
  oval(paint, 0, 0, 0.044, 0.055, colors.skin);
  oval(paint, facing * 0.012, 0.012, 0.03, 0.036, colors.skin);
  // Closed eyes: everybody listens.
  paint.strokeStyle = colors.hair;
  paint.lineWidth = 0.0055;
  paint.lineCap = "round";
  paint.beginPath();
  for (const side of [-1, 1]) {
    const eye = facing * 0.014 + side * 0.016;
    paint.moveTo(eye - 0.008, 0.002);
    paint.quadraticCurveTo(eye, 0.007, eye + 0.008, 0.002);
  }
  paint.stroke();
  paint.strokeStyle = colors.skinShade;
  paint.beginPath();
  paint.moveTo(facing * 0.016 - 0.009, 0.03);
  paint.quadraticCurveTo(facing * 0.016, 0.034, facing * 0.016 + 0.009, 0.03);
  paint.stroke();
  drawHair(paint, colors, facing, hair);
  paint.restore();
}

function drawHair(paint: Paint, { hair: color, edge, suit }: BandColors, facing: number, hair: Hair): void {
  paint.fillStyle = color;
  paint.beginPath();
  paint.moveTo(-0.05, 0.006);
  paint.bezierCurveTo(-0.062, -0.075, 0.062, -0.075, 0.05, 0.006);
  paint.bezierCurveTo(0.044 + facing * 0.004, -0.02, 0.03 + facing * 0.012, -0.03, facing * 0.012, -0.03);
  paint.bezierCurveTo(-0.03 + facing * 0.012, -0.03, -0.044 + facing * 0.004, -0.02, -0.05, 0.006);
  paint.fill();
  if (hair === "bun") oval(paint, -facing * 0.034, -0.054, 0.024, 0.022, color);
  if (hair === "cap") {
    oval(paint, 0, -0.034, 0.056, 0.026, suit);
    oval(paint, facing * 0.03, -0.022, 0.04, 0.009, suit);
  }
  // The lamps catch the top of the head.
  paint.strokeStyle = edge;
  paint.lineWidth = 0.005;
  paint.beginPath();
  paint.arc(0, hair === "cap" ? -0.012 : -0.004, 0.051, Math.PI * 1.15, Math.PI * 1.85);
  paint.stroke();
}

interface Body {
  /** The middle of the hips and of the shoulders. */
  hips: readonly [number, number];
  shoulders: readonly [number, number];
  /** Half of the width at the shoulders. */
  half: number;
}

/** A jacket or a waistcoat over a white shirt. */
export function drawTorso(
  { paint, colors, nod }: Playing,
  { half, hips: [hipX, hipY], shoulders: [shoulderX, shoulderY] }: Body,
  look: "jacket" | "waistcoat",
): void {
  const top = shoulderX + nod;
  const outline = (inset: number) => {
    paint.beginPath();
    paint.moveTo(hipX - half * 0.78 + inset, hipY);
    paint.bezierCurveTo(
      hipX - half * 0.8 + inset,
      hipY - 0.12,
      top - half * 1.05 + inset,
      shoulderY + 0.1,
      top - half + inset,
      shoulderY + 0.02,
    );
    paint.quadraticCurveTo(top - half * 0.6, shoulderY - 0.015, top, shoulderY - 0.02);
    paint.quadraticCurveTo(top + half * 0.6, shoulderY - 0.015, top + half - inset, shoulderY + 0.02);
    paint.bezierCurveTo(
      top + half * 1.05 - inset,
      shoulderY + 0.1,
      hipX + half * 0.8 - inset,
      hipY - 0.12,
      hipX + half * 0.78 - inset,
      hipY,
    );
    paint.closePath();
  };
  outline(0);
  paint.fillStyle = look === "jacket" ? colors.suit : colors.shirt;
  paint.fill();
  if (look === "waistcoat") {
    outline(half * 0.2);
    paint.fillStyle = colors.suit;
    paint.fill();
  }
  paint.fillStyle = colors.shirt;
  paint.beginPath();
  paint.moveTo(top - half * 0.32, shoulderY - 0.018);
  paint.lineTo(top + half * 0.32, shoulderY - 0.018);
  paint.lineTo((top + hipX) / 2, shoulderY + 0.13);
  paint.closePath();
  paint.fill();
  outline(0);
  paint.strokeStyle = colors.edge;
  paint.lineWidth = 0.007;
  paint.stroke();
}

/** The colour of the arms that go with a look. */
export const sleeve = ({ shirt, suit }: BandColors, look: "jacket" | "waistcoat"): string => (look === "jacket" ? suit : shirt);

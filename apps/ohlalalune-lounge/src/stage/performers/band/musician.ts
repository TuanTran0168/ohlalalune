/** What every musician has in common: light, clothes, a head and arms. */
import type { Paint } from "@/stage/drawing/brush";
import { type Color, css, mix } from "@/stage/drawing/color";
import { clamp, FULL_TURN, type Point } from "@/stage/drawing/numbers";
import { type Complexion, drawFace, drawNeck, type DrawOnFace, type Head, type Look } from "@/stage/performers/face";
import { fold, inside, roundLimb, soft } from "@/stage/performers/modelling";
import type { Frame } from "@/stage/room/frame";

/** The colours of the band in the light of this moment. */
export interface BandColors {
  light: Color;
  suit: string;
  suitShade: string;
  shirt: string;
  edge: string;
  wood: string;
  darkWood: string;
  black: string;
  brass: string;
  brassShade: string;
  chrome: string;
  ivory: string;
  /** What is worn, as light and shade. */
  jacket: Material;
  trousers: Material;
  linen: Material;
  brightness: number;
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

/** Cloth in the light and out of it. */
export interface Material {
  bright: Color;
  shade: Color;
}

/** Who plays. Nobody here is drawn after a real person. */
export interface Musician extends Complexion {
  look: Look;
  drawHairBehind?: DrawOnFace;
  drawHair: DrawOnFace;
}

const CREASES = [0.45, 0.56] as const;
const DARKEST_LIGHT: Color = [30, 12, 16];
const NOD_SIZE = 0.02;

export function bandColors({ mood }: Frame): BandColors {
  const brightness = clamp(mood.stage * 0.9 + mood.house * 0.3, 0, 1);
  const light = mix(DARKEST_LIGHT, mood.light, brightness);
  /** Its colour in the dark, in full light, and how much of the lamps it takes on. */
  const litColor = (dark: Color, bright: Color, tint: number) => mix(mix(dark, bright, brightness), light, tint);
  const lit = (dark: Color, bright: Color, tint: number) => css(litColor(dark, bright, tint));
  return {
    light,
    suit: lit([22, 14, 18], [52, 42, 54], 0.12),
    suitShade: lit([14, 8, 11], [30, 23, 31], 0.08),
    shirt: lit([64, 50, 50], [226, 214, 202], 0.25),
    edge: css(light, 0.28),
    wood: lit([48, 20, 14], [172, 88, 46], 0.18),
    darkWood: lit([32, 13, 11], [104, 46, 28], 0.14),
    black: lit([12, 7, 9], [24, 17, 22], 0.08),
    brass: lit([70, 44, 18], [246, 196, 98], 0.2),
    brassShade: lit([44, 26, 10], [168, 112, 42], 0.15),
    chrome: lit([50, 44, 50], [214, 210, 220], 0.25),
    ivory: lit([80, 66, 60], [250, 242, 230], 0.15),
    jacket: { bright: litColor([30, 20, 25], [78, 64, 78], 0.14), shade: litColor([12, 7, 10], [24, 18, 26], 0.05) },
    trousers: { bright: litColor([22, 14, 18], [56, 46, 58], 0.1), shade: litColor([10, 6, 8], [18, 13, 20], 0.04) },
    linen: { bright: litColor([76, 62, 60], [238, 226, 214], 0.22), shade: litColor([46, 34, 36], [138, 120, 122], 0.14) },
    brightness,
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

/** A leg or a sleeve along these points: round, and thinner towards the end. */
export function clothed(paint: Paint, points: readonly [Point, Point, Point?], width: number, material: Material): void {
  const [from, middle, end] = points;
  const to = end ?? middle;
  // Three points are joints, and a bend has to reach further than the joint it goes through.
  const bend: Point = end
    ? [middle[0] * 1.5 - (from[0] + end[0]) * 0.25, middle[1] * 1.5 - (from[1] + end[1]) * 0.25]
    : [(from[0] + to[0]) / 2, (from[1] + to[1]) / 2];
  roundLimb(paint, [from, bend, to], { ...material, widths: [width * 1.06, width * 0.74], creases: end ? CREASES : [] });
}

const SKIN_LIT: Color = [226, 170, 138];
const SKIN_SHADE: Color = [142, 84, 68];

/** A hand at work, seen from the tables: the back of it, and the knuckles. */
export function hand(paint: Paint, x: number, y: number, { brightness, light }: BandColors): void {
  const inLight = (color: Color) => mix(mix(mix(color, DARKEST_LIGHT, 0.7), color, brightness), light, 0.18);
  const shade = inLight(SKIN_SHADE);
  oval(paint, x, y + 0.001, 0.0205, 0.0165, css(shade));
  paint.lineCap = "round";
  paint.strokeStyle = css(inLight(SKIN_LIT));
  paint.lineWidth = 0.0066;
  paint.beginPath();
  for (const finger of [-0.0125, -0.0042, 0.0042, 0.0125]) {
    paint.moveTo(x + finger * 0.75, y - 0.008);
    paint.lineTo(x + finger, y + 0.0095 - Math.abs(finger) * 0.25);
  }
  paint.stroke();
  soft(paint, x - 0.003, y - 0.007, 0.014, 0.009, inLight(SKIN_LIT), 0.9);
}

export function shoe(paint: Paint, x: number, y: number, direction: 1 | -1, { black }: BandColors): void {
  oval(paint, x + direction * 0.014, y, 0.038, 0.013, black);
}

interface Body {
  /** The middle of the hips and of the shoulders. */
  hips: Point;
  shoulders: Point;
  /** Half of the width at the shoulders. */
  half: number;
  /** The middle of the head, and where it looks: to the left, ahead or to the right. */
  head: Point;
  facing: -1 | 0 | 1;
}

/** From the middle of a head to the top of its neck. */
const NECK_BELOW = 0.078;
const HEAD_SCALE = 0.9;
const LOOKS_AT_BEATS = 16;
/** How far the shoulders go with a nod, and how much further the head goes. */
const SHOULDERS_NOD = 0.7;
const HEAD_NODS = { aside: 0.3, down: 0.35 };
/** Half of the opening of the collar, as a share of half the shoulders. */
const COLLAR = 0.3;

/** Somebody from the hips up: a jacket, or a waistcoat over a white shirt. */
export function drawPerson(playing: Playing, body: Body, outfit: "jacket" | "waistcoat", musician: Musician): void {
  const { beat, colors, groove, nod, paint } = playing;
  const {
    facing,
    half,
    head: [headX, headY],
    shoulders: [shoulderX],
  } = body;
  const inLight = (color: Color, tint: number) =>
    mix(mix(mix(color, DARKEST_LIGHT, 0.72), color, colors.brightness), colors.light, tint);
  // Eyes on the instrument, and now and then on the singer.
  const isLookingUp = groove > 0 && Math.floor(beat) % LOOKS_AT_BEATS > LOOKS_AT_BEATS * 0.7;
  const head: Head = {
    skin: inLight(musician.skin, 0.18),
    skinShade: inLight(musician.skinShade, 0.14),
    hair: inLight(musician.hair, 0.04),
    light: colors.light,
    flower: inLight(FLOWER, 0.1),
    energy: 0,
    gaze: isLookingUp ? 0.8 : 0.18,
  };
  const atHead = (tilt: number, draw: () => void) => {
    paint.save();
    // The head sits on the shoulders: it goes where they go, and a little further.
    paint.translate(headX + nod * (SHOULDERS_NOD + HEAD_NODS.aside * (facing || 1)), headY + NECK_BELOW + nod * HEAD_NODS.down);
    paint.rotate(tilt);
    paint.scale(HEAD_SCALE, HEAD_SCALE);
    draw();
    paint.restore();
  };
  const tilt = nod * 3.4 * (facing || 1) + (isLookingUp ? 0 : facing * 0.05);
  atHead(tilt, () => musician.drawHairBehind?.(paint, head));
  const intoCollar = {
    x: (shoulderX - headX - nod * HEAD_NODS.aside * (facing || 1)) / HEAD_SCALE,
    half: (half * COLLAR * 0.94) / HEAD_SCALE,
  };
  atHead(0, () => drawNeck(paint, head, musician.look, intoCollar));
  drawTorso(playing, body, outfit);
  atHead(tilt, () => {
    drawFace(paint, head, musician.look, facing);
    musician.drawHair(paint, head);
  });
}

const FLOWER: Color = [236, 214, 204];

function drawTorso({ paint, colors, nod }: Playing, { half, hips, shoulders }: Body, outfit: "jacket" | "waistcoat"): void {
  const [hipX, hipY] = hips;
  const [shoulderX, shoulderY] = shoulders;
  const top = shoulderX + nod * SHOULDERS_NOD;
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
    paint.quadraticCurveTo(top - half * 0.66, shoulderY - 0.016, top - half * COLLAR, shoulderY - 0.03);
    paint.quadraticCurveTo(top, shoulderY - 0.002, top + half * COLLAR, shoulderY - 0.03);
    paint.quadraticCurveTo(top + half * 0.66, shoulderY - 0.016, top + half - inset, shoulderY + 0.02);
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
  const fill = ({ bright, shade }: Material, inset: number) => {
    const round = paint.createLinearGradient(top - half, 0, top + half, 0);
    round.addColorStop(0, css(mix(shade, bright, 0.55)));
    round.addColorStop(0.32, css(bright));
    round.addColorStop(0.68, css(mix(shade, bright, 0.5)));
    round.addColorStop(1, css(shade));
    outline(inset);
    paint.fillStyle = round;
    paint.fill();
    inside(paint, () => {
      soft(paint, (top + hipX) / 2, hipY, half * 1.2, 0.1, shade, 0.7);
      fold(paint, shade, 0.005, 0.6, () => {
        paint.moveTo(hipX - half * 0.6, hipY - 0.07);
        paint.quadraticCurveTo(hipX, hipY - 0.03, hipX + half * 0.5, hipY - 0.085);
        paint.moveTo(top + half * 0.8, shoulderY + 0.1);
        paint.quadraticCurveTo(top + half * 0.5, shoulderY + 0.135, top + half * 0.2, shoulderY + 0.13);
      });
    });
  };
  const { jacket, linen } = colors;
  fill(outfit === "jacket" ? jacket : linen, 0);
  if (outfit === "waistcoat") fill(jacket, half * 0.24);
  // The shirt in the opening, and the edges of the cloth around it.
  const middle = (top + hipX) / 2;
  paint.fillStyle = css(mix(linen.shade, linen.bright, 0.8));
  paint.beginPath();
  paint.moveTo(top - half * COLLAR, shoulderY - 0.028);
  paint.quadraticCurveTo(top, shoulderY - 0.002, top + half * COLLAR, shoulderY - 0.028);
  paint.lineTo(middle, shoulderY + 0.14);
  paint.closePath();
  paint.fill();
  paint.fillStyle = css(mix(jacket.shade, jacket.bright, 0.7));
  for (const side of [-1, 1]) {
    paint.beginPath();
    paint.moveTo(top + side * half * COLLAR, shoulderY - 0.032);
    paint.lineTo(top + side * half * 0.56, shoulderY + 0.045);
    paint.lineTo(middle, shoulderY + 0.145);
    paint.closePath();
    paint.fill();
  }
  drawCollar(paint, colors, [top, shoulderY], half);
  if (outfit === "waistcoat") return;
  paint.fillStyle = colors.black;
  paint.beginPath();
  for (const side of [-1, 1]) {
    paint.moveTo(top, shoulderY - 0.006);
    paint.lineTo(top + side * 0.024, shoulderY - 0.019);
    paint.lineTo(top + side * 0.024, shoulderY + 0.008);
    paint.closePath();
  }
  paint.fill();
}

/** The two wings of a shirt collar, folded down around the neck. */
function drawCollar(paint: Paint, { linen }: BandColors, [x, y]: Point, half: number): void {
  for (const side of [-1, 1]) {
    paint.fillStyle = css(mix(linen.shade, linen.bright, side < 0 ? 1 : 0.82));
    paint.beginPath();
    paint.moveTo(x + side * half * (COLLAR - 0.03), y - 0.042);
    paint.quadraticCurveTo(x + side * half * 0.16, y - 0.016, x + side * 0.001, y - 0.009);
    paint.lineTo(x + side * half * 0.2, y + 0.016);
    paint.lineTo(x + side * half * (COLLAR + 0.1), y - 0.022);
    paint.closePath();
    paint.fill();
    paint.strokeStyle = css(linen.shade, 0.7);
    paint.lineWidth = 0.0014;
    paint.stroke();
  }
}

/** The cloth of the arms that go with an outfit. */
export const sleeve = ({ jacket, linen }: BandColors, outfit: "jacket" | "waistcoat"): Material =>
  outfit === "jacket" ? jacket : linen;

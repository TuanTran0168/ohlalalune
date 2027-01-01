/** What a musician is given to play one moment, and who they are. */
import type { Paint } from "@/stage/drawing/brush";
import type { Color } from "@/stage/drawing/color";
import type { Point } from "@/stage/drawing/numbers";
import type { Complexion, DrawOnFace, Look } from "@/stage/performers/face";
import type { Frame } from "@/stage/room/frame";

import { type BandColors, bandColors, clothOf, type Material } from "./light";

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

/** Most people hold the neck of a guitar in their left hand, which is on the right as seen from the tables. */
export const mirrored =
  (draw: DrawMusician): DrawMusician =>
  (playing) => {
    playing.paint.save();
    playing.paint.scale(-1, 1);
    draw(playing);
    playing.paint.restore();
  };

/** What is worn above the trousers. */
export type Outfit = "jacket" | "waistcoat" | "shirt" | "tee";

/** Who plays. Nobody here is drawn after a real person. */
export interface Musician extends Complexion {
  look: Look;
  outfit: Outfit;
  /** The colour of a shirt or a tee. */
  top?: Color;
  drawHairBehind?: DrawOnFace;
  drawHair: DrawOnFace;
}

const NOD_SIZE = 0.02;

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

export interface Body {
  /** The middle of the hips and of the shoulders. */
  hips: Point;
  shoulders: Point;
  /** Half of the width at the shoulders. */
  half: number;
  /** Where the head looks: to the left, ahead or to the right. */
  facing: -1 | 0 | 1;
}

/** How far the shoulders go with a nod. */
const SHOULDERS_NOD = 0.7;
/** Where the middle of the shoulders is at this moment. Arms, neck and cloth all start from here. */
export const topOf = ({ shoulders }: Body, nod: number): number => shoulders[0] + nod * SHOULDERS_NOD;

/** What the sleeves are made of. */
export const sleeveOf = (colors: BandColors, { outfit, top }: Musician): Material => {
  if (outfit === "jacket") return colors.jacket;
  return outfit === "waistcoat" || !top ? colors.linen : clothOf(colors, top);
};

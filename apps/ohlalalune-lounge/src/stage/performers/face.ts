import type { Paint } from "@/stage/drawing/brush";
import { type Color, css, mix, WHITE } from "@/stage/drawing/color";
import { FULL_TURN } from "@/stage/drawing/numbers";

import { soft } from "./modelling";

/** The colours that somebody is born with. */
export interface Complexion {
  skin: Color;
  /** Skin that the lamps do not reach. */
  skinShade: Color;
  hair: Color;
}

/** A head at this moment, in the light that falls on it. */
export interface Head extends Complexion {
  light: Color;
  flower: Color;
  /** How far the mouth is open. */
  energy: number;
  /** How far the eyes are open, from 0 to 1. */
  gaze: number;
}

/** From the top of the neck, where the head turns. */
export type DrawOnFace = (paint: Paint, head: Head) => void;

export interface Look {
  /** Half of the width of the jaw and of the neck. */
  jaw: number;
  neck: number;
  lips: Color;
  brow: number;
  lashes: number;
  /** Painted lips, and lashes that turn up at the end. */
  hasMakeUp: boolean;
  /** Drawn on the skin, under the mouth. */
  beard?: DrawOnFace;
  /** Drawn last. */
  glasses?: DrawOnFace;
}

const BLUSH: Color = [214, 92, 84];
const MOUTH: Color = [52, 10, 18];
const TEETH: Color = [238, 226, 216];
const EYE_WHITE: Color = [226, 214, 206];
const IRIS: Color = [66, 38, 26];
const LASH: Color = [26, 12, 14];
const EYE = { x: 0.0205, y: -0.068, half: 0.0112 } as const;
const MOUTH_HEIGHT = -0.031;
/** How far the features move when the head looks to one side. */
const TURN_SIZE = 0.0095;

function traceFace(paint: Paint, jaw: number): void {
  const chin = jaw * 0.58;
  const cheek = 0.031 + jaw * 0.33;
  paint.beginPath();
  paint.moveTo(-0.0445, -0.088);
  paint.bezierCurveTo(-0.046, -0.052, -cheek, -0.028, -chin, -0.008);
  paint.quadraticCurveTo(0, 0.001, chin, -0.008);
  paint.bezierCurveTo(cheek, -0.028, 0.046, -0.052, 0.0445, -0.088);
  paint.bezierCurveTo(0.044, -0.143, -0.044, -0.143, -0.0445, -0.088);
  paint.closePath();
}

/** Neck, face, eyes and a mouth that sings. `turn` is -1, 0 or 1: where the head looks. */
export function drawFace(paint: Paint, head: Head, look: Look, turn: -1 | 0 | 1 = 0): void {
  const { light, skin, skinShade } = head;
  const lit = mix(mix(skin, light, 0.25), WHITE, 0.3);
  for (const side of [-1, 1]) {
    if (side === turn) continue; // behind the cheek
    paint.fillStyle = css(mix(skin, skinShade, side < 0 ? 0.3 : 0.62), 1);
    paint.beginPath();
    paint.ellipse(side * 0.0455, -0.068, 0.006, 0.0115, side * 0.15, 0, FULL_TURN);
    paint.fill();
  }
  traceFace(paint, look.jaw);
  const tone = paint.createLinearGradient(-0.05, -0.11, 0.05, -0.02);
  tone.addColorStop(0, css(mix(skin, lit, 0.22), 1));
  tone.addColorStop(0.5, css(skin, 1));
  tone.addColorStop(1, css(mix(skin, skinShade, 0.5), 1));
  paint.fillStyle = tone;
  paint.fill();

  paint.save();
  paint.clip();
  paint.translate(turn * TURN_SIZE, 0);
  model(paint, head, lit, look.hasMakeUp);
  look.beard?.(paint, head);
  drawMouth(paint, head, look);
  paint.restore();

  paint.save();
  paint.translate(turn * TURN_SIZE, 0);
  for (const side of [-1, 1] as const) drawEye(paint, head, look, side);
  look.glasses?.(paint, head);
  paint.restore();
}

/** Where a neck goes into the clothes, from the top of the neck. */
export interface NeckBase {
  x: number;
  half: number;
}

/**
 * Drawn before the clothes, whose collar lies around it. Without a collar it widens into the shoulders. With one it has
 * to end inside, also when the head is not above the middle of the shoulders.
 */
export function drawNeck(
  paint: Paint,
  { skin, skinShade }: Head,
  { neck }: Look,
  base: NeckBase = { x: 0, half: neck * 2 },
): void {
  const tone = paint.createLinearGradient(0, -0.02, 0, 0.05);
  tone.addColorStop(0, css(mix(skin, skinShade, 0.9), 1));
  tone.addColorStop(0.45, css(mix(skin, skinShade, 0.5), 1));
  tone.addColorStop(1, css(mix(skin, skinShade, 0.2), 1));
  paint.fillStyle = tone;
  paint.beginPath();
  paint.moveTo(-neck, -0.045);
  paint.lineTo(neck, -0.045);
  paint.quadraticCurveTo(base.x + neck * 0.94, 0.012, base.x + base.half, 0.05);
  paint.lineTo(base.x - base.half, 0.05);
  paint.quadraticCurveTo(base.x - neck * 0.94, 0.012, -neck, -0.045);
  paint.fill();
  // The two sinews that meet between the collar bones.
  for (const side of [-1, 1]) soft(paint, base.x * 0.7 + side * neck * 0.5, 0.016, neck * 0.24, 0.022, skin, 0.35);
}

/** Cheeks, eye sockets, the nose and the chin, made of light and shade only. */
function model(paint: Paint, { skinShade }: Head, lit: Color, hasMakeUp: boolean): void {
  soft(paint, 0.046, -0.05, 0.03, 0.062, skinShade, 0.6);
  soft(paint, -0.05, -0.045, 0.016, 0.04, skinShade, 0.35);
  soft(paint, 0, 0.002, 0.045, 0.014, skinShade, 0.5);
  soft(paint, -0.012, -0.11, 0.03, 0.018, lit, 0.42);
  for (const side of [-1, 1]) {
    soft(paint, side * EYE.x, EYE.y - 0.006, 0.0155, 0.0105, skinShade, hasMakeUp ? 0.5 : 0.42);
    soft(paint, side * 0.027, -0.047, 0.014, 0.0095, BLUSH, hasMakeUp ? 0.3 : 0.17);
  }
  soft(paint, -0.029, -0.0555, 0.0115, 0.006, lit, 0.4);
  soft(paint, 0.026, -0.0565, 0.008, 0.005, lit, 0.2);
  // The nose: its ridge, the side away from the lamps, its tip and the shade under it.
  soft(paint, 0.0068, -0.064, 0.0062, 0.018, skinShade, 0.45);
  soft(paint, -0.0008, -0.066, 0.0036, 0.017, lit, 0.5);
  soft(paint, -0.0006, -0.0505, 0.0052, 0.0042, lit, 0.45);
  soft(paint, 0.0012, -0.0442, 0.0105, 0.0042, skinShade, 0.75);
  paint.fillStyle = css(mix(skinShade, MOUTH, 0.5), 0.55);
  paint.beginPath();
  for (const side of [-1, 1]) {
    paint.moveTo(side * 0.0042 + 0.0019, -0.0462);
    paint.ellipse(side * 0.0042, -0.0462, 0.0019, 0.001, side * -0.3, 0, FULL_TURN);
  }
  paint.fill();
  soft(paint, 0, -0.0195, 0.0105, 0.0036, skinShade, 0.55);
  soft(paint, -0.002, -0.0115, 0.0085, 0.0052, lit, 0.3);
}

function drawMouth(paint: Paint, { energy, light }: Head, { hasMakeUp, lips }: Look): void {
  const open = 0.0008 + energy * 0.0095;
  const half = (hasMakeUp ? 0.0122 : 0.0116) - energy * 0.002;
  const upper = hasMakeUp ? 0.0046 : 0.0033;
  const lower = hasMakeUp ? 0.0062 : 0.0048;
  paint.save();
  paint.translate(0, MOUTH_HEIGHT);
  paint.fillStyle = css(MOUTH, 1);
  paint.beginPath();
  paint.ellipse(0, 0, half * 0.86, open, 0, 0, FULL_TURN);
  paint.fill();
  if (open > 0.003) {
    paint.fillStyle = css(TEETH, 0.72);
    paint.beginPath();
    paint.ellipse(0, -open * 0.62, half * 0.55, open * 0.28, 0, 0, FULL_TURN);
    paint.fill();
  }
  paint.fillStyle = css(mix(lips, MOUTH, 0.28), 1);
  paint.beginPath();
  paint.moveTo(-half, 0);
  paint.quadraticCurveTo(-half * 0.5, -upper * 0.8 - open, -half * 0.2, -upper - open);
  paint.quadraticCurveTo(0, -upper * 0.62 - open, half * 0.2, -upper - open);
  paint.quadraticCurveTo(half * 0.5, -upper * 0.8 - open, half, 0);
  paint.quadraticCurveTo(0, -open * 2, -half, 0);
  paint.fill();
  const shine = paint.createLinearGradient(0, open, 0, open + lower);
  shine.addColorStop(0, css(lips, 1));
  shine.addColorStop(0.45, css(mix(lips, mix(light, WHITE, 0.4), hasMakeUp ? 0.34 : 0.16), 1));
  shine.addColorStop(1, css(mix(lips, MOUTH, 0.2), 1));
  paint.fillStyle = shine;
  paint.beginPath();
  paint.moveTo(-half, 0);
  paint.quadraticCurveTo(0, open * 2, half, 0);
  paint.bezierCurveTo(half * 0.6, open + lower * 1.25, -half * 0.6, open + lower * 1.25, -half, 0);
  paint.fill();
  paint.restore();
}

function drawEye(paint: Paint, { gaze, hair, light, skinShade }: Head, { brow, hasMakeUp, lashes }: Look, side: -1 | 1): void {
  paint.save();
  paint.translate(side * EYE.x, EYE.y);
  paint.scale(side, 1); // from here on, the nose is on the left
  const { half } = EYE;
  const lid = 0.0034 - gaze * 0.0122;
  const traceLid = () => {
    paint.moveTo(-half, 0.0008);
    paint.quadraticCurveTo(0.0004, lid, half, -0.0008);
  };
  if (gaze > 0.05) {
    paint.save();
    paint.beginPath();
    traceLid();
    paint.quadraticCurveTo(0.001, 0.0054, -half, 0.0008);
    paint.clip();
    paint.fillStyle = css(mix(EYE_WHITE, light, 0.15), 1);
    paint.fillRect(-half, -0.01, half * 2, 0.02);
    paint.fillStyle = css(IRIS, 1);
    paint.beginPath();
    paint.arc(0, -0.0002, 0.0047, 0, FULL_TURN);
    paint.fill();
    paint.fillStyle = css(LASH, 1);
    paint.beginPath();
    paint.arc(0, -0.0002, 0.0021, 0, FULL_TURN);
    paint.fill();
    paint.fillStyle = css(WHITE, 0.85);
    paint.beginPath();
    paint.arc(side * -0.0014, -0.0016, 0.0009, 0, FULL_TURN);
    paint.fill();
    // The lid throws its shade on the eye.
    soft(paint, 0, lid * 0.6 - 0.001, half, 0.0028, LASH, 0.6);
    paint.restore();
  }
  paint.lineCap = "round";
  paint.strokeStyle = css(LASH, hasMakeUp ? 0.95 : 0.75);
  paint.lineWidth = lashes * 0.58;
  paint.beginPath();
  traceLid();
  if (hasMakeUp) paint.lineTo(half + 0.0026, -0.0026);
  paint.stroke();
  paint.strokeStyle = css(mix(skinShade, LASH, 0.25), 0.5);
  paint.lineWidth = 0.0012;
  paint.beginPath();
  paint.moveTo(-half * 0.8, lid * 0.5 - 0.0042);
  paint.quadraticCurveTo(0.001, lid * 0.5 - 0.0078, half * 0.95, lid * 0.5 - 0.0042);
  paint.stroke();
  // The brow: thick near the nose and thin at the temple, a little higher with open eyes.
  const lift = -0.0178 - gaze * 0.0018;
  paint.fillStyle = css(mix(hair, LASH, 0.35), 0.82);
  paint.beginPath();
  paint.moveTo(-half - 0.0004, lift + 0.0004);
  paint.quadraticCurveTo(0, lift - brow * 0.75 - 0.0022, half * 1.42, lift + 0.0036);
  paint.quadraticCurveTo(0, lift + brow * 0.35 - 0.002, -half - 0.0004, lift + brow * 0.72);
  paint.closePath();
  paint.fill();
  paint.restore();
}

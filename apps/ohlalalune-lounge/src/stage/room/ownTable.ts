import { CANDLE } from "@/stage/drawing/color";
import { clamp, FULL_TURN, smooth } from "@/stage/drawing/numbers";

import type { Frame } from "./frame";
import type { Layout } from "./layout";

/** What the guest does at their own table. Nobody else sees the glass empty. */
export interface OwnTable {
  /** How full the glass is after the last sip, from 0 to 1. */
  drink: number;
  sipStartedAt: number;
}

export const SIP_SECONDS = 2.6;
const TABLE_DEPTH = 0.075;
const FULLEST_DRINK = 0.9;
/** Six sips empty a glass, and each one can be seen. */
const SIP_SIZE = FULLEST_DRINK / 6;
/** Less than this is an empty glass, whatever the sums say. */
const EMPTY_BELOW = 0.01;
/** The parts of a sip: the hand takes the glass, lifts it, puts it back and lets go. */
const TAKEN = 0.12;
const DRINKS_FROM = 0.3;
const DRINKS_UNTIL = 0.7;
const PUT_BACK = 0.88;
/** Then somebody of the house notices the empty glass and pours. */
export const REFILL_AFTER_SECONDS = 5;
export const POUR_SECONDS = 2;
const GLASS_AT_MOUTH = 0.5;

export const createOwnTable = (): OwnTable => ({
  drink: FULLEST_DRINK,
  sipStartedAt: Number.NEGATIVE_INFINITY,
});

/** Returns false while the last sip is still going on. */
export function sip(table: OwnTable, seconds: number): boolean {
  const since = seconds - table.sipStartedAt;
  if (since >= 0 && since < SIP_SECONDS) return false;
  const left = drinkAt(table, seconds);
  if (left < EMPTY_BELOW) return false;
  table.sipStartedAt = seconds;
  table.drink = left - SIP_SIZE < EMPTY_BELOW ? 0 : left - SIP_SIZE;
  return true;
}

export const isEmpty = (table: OwnTable): boolean => table.drink === 0;

/** How full the glass is now. It goes down while the guest drinks, and up while somebody pours. */
export function drinkAt({ drink, sipStartedAt }: OwnTable, seconds: number): number {
  const since = seconds - sipStartedAt;
  if (since < 0) return drink; // the hour of the room began again
  if (since < SIP_SECONDS) {
    const drunk = clamp((since / SIP_SECONDS - DRINKS_FROM) / (DRINKS_UNTIL - DRINKS_FROM), 0, 1);
    return drink + SIP_SIZE * (1 - drunk);
  }
  if (drink > 0) return drink;
  return FULLEST_DRINK * clamp((since - SIP_SECONDS - REFILL_AFTER_SECONDS) / POUR_SECONDS, 0, 1);
}

/** The far edge of the table, in the middle of the window. */
export const tableTop = ({ tableY, usable }: Layout): number => tableY + usable * (0.03 - TABLE_DEPTH);

/** Where the glass is, and how much of the guest's arm is on its way to it. */
export interface Glass {
  x: number;
  y: number;
  /** From 0 on the table to 1 at the mouth. */
  raised: number;
  /** From 0 for a glass that nobody touches to 1 for one that is held. */
  held: number;
}

const unitOf = ({ usable }: Layout) => Math.min(usable * 0.1, 82);
/** 0 before `from`, 1 after `until`. */
const between = (part: number, from: number, until: number) => smooth((part - from) / (until - from));

/** `mouth` is where the glass goes when the guest drinks. */
export function glassAt(layout: Layout, table: OwnTable, mouth: { x: number; y: number }, seconds: number): Glass {
  const { centerX, tableRadius, tableY, usable } = layout;
  const part = (seconds - table.sipStartedAt) / SIP_SECONDS;
  const isSipping = part >= 0 && part < 1;
  const raised = isSipping ? between(part, TAKEN, DRINKS_FROM) - between(part, DRINKS_UNTIL, PUT_BACK) : 0;
  const held = isSipping ? between(part, 0, TAKEN) - between(part, PUT_BACK, 1) : 0;
  const [x, y] = [centerX + tableRadius * 0.46, tableY + usable * 0.018];
  return { x: x + (mouth.x - x) * raised, y: y + (mouth.y - y) * raised, raised, held };
}

export function drawOwnTable(frame: Frame, ground: string): void {
  const { brush, isMotionReduced, layout, seconds } = frame;
  const { paint } = brush;
  const { actionBarHeight, centerX, height, tableRadius, tableY, usable, width } = layout;
  const flicker = isMotionReduced ? 1 : 1 + Math.sin(seconds * 8.3) * 0.05 + Math.sin(seconds * 13.7) * 0.04;

  const top = paint.createRadialGradient(centerX - tableRadius * 0.46, tableY, 8, centerX, tableY, tableRadius * 1.1);
  top.addColorStop(0, "#b0603a");
  top.addColorStop(0.3, "#5e2a20");
  top.addColorStop(1, "#2a1012");
  paint.fillStyle = ground;
  paint.fillRect(0, tableY + usable * 0.03, width, height);
  paint.fillStyle = top;
  paint.beginPath();
  paint.ellipse(centerX, tableY + usable * 0.03, tableRadius * 1.3, usable * TABLE_DEPTH, 0, Math.PI, 0);
  paint.lineTo(width, height);
  paint.lineTo(0, height);
  paint.fill();
  paint.fillStyle = "#1e0b0ed9";
  paint.fillRect(0, height - actionBarHeight, width, actionBarHeight);

  const unit = unitOf(layout);
  drawSlip(frame, unit);
  drawCandle(frame, unit, flicker);
}

function drawSlip({ brush: { paint }, layout: { centerX, tableY, usable } }: Frame, unit: number): void {
  paint.save();
  paint.translate(centerX, tableY + usable * 0.012);
  paint.scale(1, 0.36);
  paint.rotate(-0.22);
  paint.fillStyle = "#e2bba8";
  paint.fillRect(-unit * 0.62, -unit * 0.5, unit * 1.2, unit);
  paint.strokeStyle = "#5c142266";
  paint.lineWidth = 1.5;
  for (let line = 0; line < 4; line += 1) {
    paint.beginPath();
    paint.moveTo(-unit * 0.48, -unit * 0.28 + line * unit * 0.2);
    paint.lineTo(unit * (0.42 - (line % 2) * 0.2), -unit * 0.28 + line * unit * 0.2);
    paint.stroke();
  }
  paint.restore();
}

function drawCandle({ brush, layout: { centerX, tableRadius, tableY, usable } }: Frame, unit: number, flicker: number): void {
  const { paint } = brush;
  const x = centerX - tableRadius * 0.46;
  const y = tableY + usable * 0.012;
  brush.addLight(() => brush.glow(x, y - unit * 0.42, unit * 3.2 * flicker, unit * 2.5 * flicker, CANDLE, 0.62));
  const jar = paint.createLinearGradient(x - unit * 0.32, 0, x + unit * 0.32, 0);
  jar.addColorStop(0, "#ffd7a0cc");
  jar.addColorStop(0.3, "#d9713d99");
  jar.addColorStop(0.8, "#a8402acc");
  jar.addColorStop(1, "#ffbf86");
  paint.fillStyle = jar;
  paint.beginPath();
  paint.roundRect(x - unit * 0.32, y - unit * 0.62, unit * 0.64, unit * 0.66, unit * 0.12);
  paint.fill();
  paint.fillStyle = "#f9e2c2";
  paint.fillRect(x - unit * 0.19, y - unit * 0.28, unit * 0.38, unit * 0.27);
  const tip = y - unit * (0.72 + 0.1 * flicker);
  paint.fillStyle = "#fff3d2";
  paint.beginPath();
  paint.moveTo(x, tip);
  paint.quadraticCurveTo(x + unit * 0.13, y - unit * 0.4, x, y - unit * 0.3);
  paint.quadraticCurveTo(x - unit * 0.13, y - unit * 0.4, x, tip);
  paint.fill();
}

const ICE = [
  [-0.1, -0.02, 0.3],
  [0.12, -0.12, -0.4],
] as const;

export function drawGlass(
  { brush: { paint }, layout, seconds }: Frame,
  table: OwnTable,
  { raised, x: left, y: bottom }: Glass,
): void {
  const unit = unitOf(layout);
  const height = unit * 1.05;
  const half = unit * 0.3;
  const drink = drinkAt(table, seconds);
  const liquid = 4 + (height * 0.86 - 4) * drink;
  const surface = half * (0.82 + 0.16 * drink);

  paint.save();
  // The person is further away than the table, so the glass gets smaller.
  const far = 1 - raised * (1 - GLASS_AT_MOUTH);
  paint.translate(left, bottom);
  paint.scale(far, far);
  paint.rotate(-raised * 0.3);
  const tea = paint.createLinearGradient(-half, 0, half, 0);
  tea.addColorStop(0, "#f09a4f");
  tea.addColorStop(0.5, "#b3482c");
  tea.addColorStop(1, "#6d1f22");
  if (drink > EMPTY_BELOW) {
    paint.fillStyle = tea;
    paint.beginPath();
    paint.moveTo(-surface, -liquid);
    paint.lineTo(surface, -liquid);
    paint.lineTo(half * 0.78, -4);
    paint.lineTo(-half * 0.78, -4);
    paint.closePath();
    paint.fill();
  }
  if (drink > 0.3) {
    paint.fillStyle = "#ffe9cf55";
    for (const [x, y, turn] of ICE) {
      paint.save();
      paint.translate(x * unit, -liquid + unit * 0.1 - y * unit * 0.6);
      paint.rotate(turn);
      paint.fillRect(-unit * 0.09, -unit * 0.09, unit * 0.18, unit * 0.18);
      paint.restore();
    }
  }
  paint.strokeStyle = "#ffe7cfaa";
  paint.lineWidth = 2;
  paint.beginPath();
  paint.moveTo(-half, -height);
  paint.lineTo(-half * 0.82, 0);
  paint.lineTo(half * 0.82, 0);
  paint.lineTo(half, -height);
  paint.stroke();
  paint.beginPath();
  paint.ellipse(0, -height, half, half * 0.22, 0, 0, FULL_TURN);
  paint.stroke();
  paint.restore();
}

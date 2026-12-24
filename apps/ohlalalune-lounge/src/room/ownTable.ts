import { CANDLE } from "@/drawing/color";
import { clamp, FULL_TURN } from "@/drawing/numbers";

import type { Frame } from "./frame";

/** What the guest does at their own table. Nobody else sees the glass empty. */
export interface OwnTable {
  /** From 0 to 1. */
  drink: number;
  sipStartedAt: number;
  isPhoneLit: boolean;
}

export const SIP_SECONDS = 2.6;
const FULLEST_DRINK = 0.8;
const EMPTIEST_DRINK = 0.2;
const SIP_SIZE = 0.13;

export const createOwnTable = (): OwnTable => ({
  drink: FULLEST_DRINK,
  sipStartedAt: Number.NEGATIVE_INFINITY,
  isPhoneLit: false,
});

/** Returns false while the last sip is still going on. */
export function sip(table: OwnTable, seconds: number): boolean {
  const since = seconds - table.sipStartedAt;
  if (since >= 0 && since < SIP_SECONDS) return false;
  table.sipStartedAt = seconds;
  table.drink = table.drink < EMPTIEST_DRINK ? FULLEST_DRINK : table.drink - SIP_SIZE;
  return true;
}

export function drawOwnTable(frame: Frame, table: OwnTable, ground: string): void {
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
  paint.ellipse(centerX, tableY + usable * 0.03, tableRadius * 1.3, usable * 0.075, 0, Math.PI, 0);
  paint.lineTo(width, height);
  paint.lineTo(0, height);
  paint.fill();
  paint.fillStyle = "#1e0b0ed9";
  paint.fillRect(0, height - actionBarHeight, width, actionBarHeight);

  const unit = Math.min(usable * 0.1, 82);
  drawSlip(frame, unit);
  drawCandle(frame, unit, flicker);
  drawDrink(frame, unit, table);
  if (table.isPhoneLit) drawPhone(frame, unit);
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

function drawDrink(
  { brush: { paint }, layout: { centerX, tableRadius, tableY, usable }, seconds }: Frame,
  unit: number,
  table: OwnTable,
): void {
  const since = seconds - table.sipStartedAt;
  const raise = since >= 0 && since < SIP_SECONDS ? Math.sin(clamp(since / SIP_SECONDS, 0, 1) * Math.PI) : 0;
  const height = unit * 1.05;
  const half = unit * 0.3;
  const liquid = height * 0.86 * table.drink;
  const surface = half * (0.82 + 0.16 * table.drink);

  paint.save();
  paint.translate(centerX + tableRadius * 0.46 - raise * tableRadius * 0.2, tableY + usable * 0.018 - raise * unit * 1.1);
  paint.scale(1 + raise * 0.7, 1 + raise * 0.7);
  paint.rotate(-raise * 0.3);
  const tea = paint.createLinearGradient(-half, 0, half, 0);
  tea.addColorStop(0, "#f09a4f");
  tea.addColorStop(0.5, "#b3482c");
  tea.addColorStop(1, "#6d1f22");
  paint.fillStyle = tea;
  paint.beginPath();
  paint.moveTo(-surface, -liquid);
  paint.lineTo(surface, -liquid);
  paint.lineTo(half * 0.78, -4);
  paint.lineTo(-half * 0.78, -4);
  paint.closePath();
  paint.fill();
  if (table.drink > 0.3) {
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

function drawPhone({ brush, isMotionReduced, layout: { centerX, tableRadius, tableY }, mood }: Frame, unit: number): void {
  const { paint } = brush;
  const x = centerX - tableRadius * 0.2 + (isMotionReduced ? 0 : Math.sin((mood.beat * Math.PI) / 2) * unit * 0.25);
  const y = tableY - unit * 1.3;
  paint.strokeStyle = "#2a1114";
  paint.lineWidth = unit * 0.5;
  paint.lineCap = "round";
  paint.beginPath();
  paint.moveTo(centerX - tableRadius * 0.24, tableY + unit * 0.7);
  paint.lineTo(x, y + unit * 0.7);
  paint.stroke();
  paint.fillStyle = "#c98d72";
  paint.beginPath();
  paint.ellipse(x, y + unit * 0.5, unit * 0.34, unit * 0.28, 0, 0, FULL_TURN);
  paint.fill();
  paint.fillStyle = "#170b0e";
  paint.beginPath();
  paint.roundRect(x - unit * 0.29, y - unit * 0.55, unit * 0.58, unit * 1.1, unit * 0.1);
  paint.fill();
  paint.fillStyle = "#c98d72";
  for (let finger = 0; finger < 3; finger += 1) {
    paint.beginPath();
    paint.roundRect(x - unit * 0.36, y + unit * (0.18 + finger * 0.13), unit * 0.3, unit * 0.11, 4);
    paint.fill();
  }
  brush.dot(x - unit * 0.13, y - unit * 0.38, unit * 0.08, "#fffdf5");
  brush.addLight(() => brush.glow(x - unit * 0.13, y - unit * 0.38, unit * 1.5, unit * 1.5, [255, 244, 222], 0.7));
}

import { clamp } from "./numbers";

export type Color = readonly [red: number, green: number, blue: number];

export const CANDLE: Color = [255, 181, 107];
export const CREAM: Color = [247, 227, 207];
export const WHITE: Color = [255, 255, 255];

export function mix(from: Color, to: Color, amount: number): Color {
  return [from[0] + (to[0] - from[0]) * amount, from[1] + (to[1] - from[1]) * amount, from[2] + (to[2] - from[2]) * amount];
}

export const css = (color: Color, alpha = 1) =>
  `rgba(${Math.round(color[0])},${Math.round(color[1])},${Math.round(color[2])},${clamp(alpha, 0, 1).toFixed(3)})`;

/** Accepts `#rrggbb`, the only form the contracts allow. */
export function parseColor(hex: string): Color {
  const value = Number.parseInt(hex.slice(1), 16);
  return [(value >> 16) & 255, (value >> 8) & 255, value & 255];
}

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

const LINEAR_BELOW = 0.04045;
const SHARE_OF_LIGHT: Color = [0.2126, 0.7152, 0.0722];

/** How bright a colour is to the eye, from 0 to 1, as the accessibility guidelines measure it. */
const luminanceOf = (color: Color): number =>
  color
    .map((channel) => channel / 255)
    .map((channel) => (channel <= LINEAR_BELOW ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4))
    .reduce((sum, channel, index) => sum + channel * (SHARE_OF_LIGHT[index] ?? 0), 0);

/** From 1 to 21. Words need 4.5. */
export function contrastOf(one: Color, other: Color): number {
  const [first, second] = [luminanceOf(one), luminanceOf(other)];
  return (Math.max(first, second) + 0.05) / (Math.min(first, second) + 0.05);
}

/** Accepts `#rrggbb`, the only form the contracts allow. */
export function parseColor(hex: string): Color {
  const value = Number.parseInt(hex.slice(1), 16);
  return [(value >> 16) & 255, (value >> 8) & 255, value & 255];
}

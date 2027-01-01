/** The colours of the band in the light of this moment. */
import { type Color, css, mix } from "@/stage/drawing/color";
import { clamp } from "@/stage/drawing/numbers";
import type { Frame } from "@/stage/room/frame";

/** Cloth in the light and out of it. */
export interface Material {
  bright: Color;
  shade: Color;
}

export interface BandColors {
  light: Color;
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

const DARKEST_LIGHT: Color = [30, 12, 16];

export function bandColors({ mood }: Frame): BandColors {
  const brightness = clamp(mood.stage * 0.9 + mood.house * 0.3, 0, 1);
  const light = mix(DARKEST_LIGHT, mood.light, brightness);
  /** Its colour in the dark, in full light, and how much of the lamps it takes on. */
  const litColor = (dark: Color, bright: Color, tint: number) => mix(mix(dark, bright, brightness), light, tint);
  const lit = (dark: Color, bright: Color, tint: number) => css(litColor(dark, bright, tint));
  return {
    light,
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

/** Any other colour in the light of this moment. */
export const underLamps = ({ brightness, light }: BandColors, color: Color, tint: number): Color =>
  mix(mix(mix(color, DARKEST_LIGHT, 0.72), color, brightness), light, tint);

/** Cloth, lacquer or whatever else has one colour of its own. */
const NIGHT: Color = [14, 9, 14];
export const clothOf = (colors: BandColors, color: Color): Material => ({
  bright: underLamps(colors, color, 0.14),
  shade: underLamps(colors, mix(color, NIGHT, 0.66), 0.06),
});

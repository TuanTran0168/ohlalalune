import type { Color } from "./color";
import { clamp } from "./numbers";
import { createRandom, type Random } from "./random";

/** One of the few colours a picture is made again with, from the darkest to the brightest. */
export interface Ink {
  /** How much of the picture is at most this bright, from 0 to 1. */
  upTo: number;
  /** It is never used for anything darker than this, from 0 to 255: an even wall stays even. */
  from?: number;
  /** Where the picture was red or yellow, and where it was blue or green. */
  warm: Color;
  cold: Color;
  /** What the surface is like. It makes the colour a little darker or brighter. */
  grain?: Grain;
}

/** A square of brightness that repeats without a seam. */
export type Grain = Uint8Array;

export const GRAIN_SIZE = 512;
/** In a grain this changes nothing. */
export const PLAIN = 128;

const SHADES = 256;
const WARMTHS = 32;
/** A pixel this much redder than blue, or the other way round, is fully warm or cold. */
const FULLY_WARM = 0.5;
/** Two inks run into each other over so many shades, which also keeps edges smooth. */
const SEEPS = 5;
/** Every so many pixels are enough to know how bright a picture is. */
const LOOKED_AT = 7;
const OPAQUE = 200;
/** How one ink gives way to the next: where the grain is brighter, the brighter ink begins earlier. */
export interface Screen {
  grain: Grain;
  /** Over how many shades, of 256. */
  reach: number;
}

/** Without anything else the border between two inks is only not quite straight. */
const WAVER = 7;
const UNEVENNESS_SEED = 41;

/** Paints a grain once. Nothing random may differ between guests, so it always starts from the same seed. */
export function createGrain(seed: number, toneAt: (random: Random) => (x: number, y: number) => number): Grain {
  const grain = new Uint8Array(GRAIN_SIZE * GRAIN_SIZE);
  const tone = toneAt(createRandom(seed));
  for (let y = 0; y < GRAIN_SIZE; y += 1)
    for (let x = 0; x < GRAIN_SIZE; x += 1) grain[y * GRAIN_SIZE + x] = clamp(Math.round(tone(x, y) * PLAIN), 0, 255);
  return grain;
}

/** Soft clouds without any seam, from -1 to 1. With more rows than cells across they are long and flat. */
export function createClouds(random: Random, cells: number, rows = cells): (x: number, y: number) => number {
  const points = Array.from({ length: cells * rows }, () => random() * 2 - 1);
  const pointAt = (column: number, row: number) => points[(row % rows) * cells + (column % cells)] ?? 0;
  const ease = (part: number) => part * part * (3 - 2 * part);
  return (x, y) => {
    const [across, down] = [(x / GRAIN_SIZE) * cells, (y / GRAIN_SIZE) * rows];
    const [column, row] = [Math.floor(across), Math.floor(down)];
    const [right, below] = [ease(across - column), ease(down - row)];
    const above = pointAt(column, row) * (1 - right) + pointAt(column + 1, row) * right;
    const under = pointAt(column, row + 1) * (1 - right) + pointAt(column + 1, row + 1) * right;
    return above * (1 - below) + under * below;
  };
}

let unevenness: Screen | undefined;
const waver = (): Screen =>
  (unevenness ??= {
    reach: WAVER,
    grain: createGrain(UNEVENNESS_SEED, (random) => {
      const [wide, fine] = [createClouds(random, 9), createClouds(random, 31)];
      return (x, y) => 1 + wide(x, y) * 0.65 + fine(x, y) * 0.25;
    }),
  });

/**
 * Makes a finished picture again with a few inks. What was dark stays dark and
 * what was bright stays bright, so every place can still be recognised. It looks
 * at every pixel, so it is for layers that stand still.
 */
export function printWith(inks: readonly Ink[], canvas: HTMLCanvasElement, screen: Screen = waver()): void {
  const paint = canvas.getContext("2d");
  if (!paint) return;
  const picture = paint.getImageData(0, 0, canvas.width, canvas.height);
  const { data, height, width } = picture;
  const limits = limitsOf(inks, data);
  const { colors, strongest } = tableOf(inks, limits);
  const grains = inks.map(({ grain }) => grain);
  for (let y = 0; y < height; y += 1) {
    const grainRow = (y % GRAIN_SIZE) * GRAIN_SIZE;
    for (let x = 0; x < width; x += 1) {
      const at = (y * width + x) * 4;
      if (!data[at + 3]) continue;
      const [red, green, blue] = [data[at] ?? 0, data[at + 1] ?? 0, data[at + 2] ?? 0];
      const spot = grainRow + (x % GRAIN_SIZE);
      const drift = (((screen.grain[spot] ?? PLAIN) - PLAIN) * screen.reach) >> 7;
      const shade = clamp(shadeOf(red, green, blue) + drift, 0, SHADES - 1);
      const entry = warmthOf(red, blue, Math.max(red, green, blue)) * SHADES + shade;
      const tone = (grains[strongest[entry] ?? 0]?.[spot] ?? PLAIN) / PLAIN;
      data[at] = (colors[entry * 3] ?? 0) * tone;
      data[at + 1] = (colors[entry * 3 + 1] ?? 0) * tone;
      data[at + 2] = (colors[entry * 3 + 2] ?? 0) * tone;
    }
  }
  paint.putImageData(picture, 0, 0);
}

const shadeOf = (red: number, green: number, blue: number) => (red * 54 + green * 183 + blue * 19) >> 8;

function warmthOf(red: number, blue: number, brightest: number): number {
  const leaning = (red - blue) / (brightest + 1) / FULLY_WARM;
  return Math.round(clamp((leaning + 1) / 2, 0, 1) * (WARMTHS - 1));
}

/** The brightest shade that each ink covers in this picture. */
function limitsOf(inks: readonly Ink[], data: Uint8ClampedArray): number[] {
  const counts = new Uint32Array(SHADES);
  let total = 0;
  for (let at = 0; at < data.length; at += 4 * LOOKED_AT) {
    if ((data[at + 3] ?? 0) < OPAQUE) continue;
    const shade = shadeOf(data[at] ?? 0, data[at + 1] ?? 0, data[at + 2] ?? 0);
    counts[shade] = (counts[shade] ?? 0) + 1;
    total += 1;
  }
  const limits: number[] = [];
  let seen = 0;
  let shade = 0;
  inks.forEach(({ upTo }, index) => {
    while (shade < SHADES - 1 && seen + (counts[shade] ?? 0) <= upTo * total) {
      seen += counts[shade] ?? 0;
      shade += 1;
    }
    limits.push(Math.max(shade, inks[index + 1]?.from ?? 0));
  });
  return limits;
}

/** What every shade becomes, for every warmth, so that a pixel only has to be looked up. */
function tableOf(inks: readonly Ink[], limits: readonly number[]): { colors: Uint8Array; strongest: Uint8Array } {
  const colors = new Uint8Array(WARMTHS * SHADES * 3);
  const strongest = new Uint8Array(WARMTHS * SHADES);
  for (let warmth = 0; warmth < WARMTHS; warmth += 1) {
    const isWarm = clamp((warmth / (WARMTHS - 1)) * 3 - 1, 0, 1);
    for (let shade = 0; shade < SHADES; shade += 1) {
      const entry = warmth * SHADES + shade;
      let mixed: number[] = [0, 0, 0];
      inks.forEach(({ cold, warm }, index) => {
        const begins = index === 0 ? 1 : clamp((shade - (limits[index - 1] ?? 0)) / SEEPS, 0, 1);
        if (begins >= 0.5) strongest[entry] = index;
        mixed = mixed.map((channel, part) => {
          const own = (cold[part] ?? 0) + ((warm[part] ?? 0) - (cold[part] ?? 0)) * isWarm;
          return channel + (own - channel) * begins;
        });
      });
      colors.set(mixed, entry * 3);
    }
  }
  return { colors, strongest };
}

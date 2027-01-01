/** What instruments are made of: metal, lacquer, stands, cymbals and amplifiers. */
import type { Paint } from "@/stage/drawing/brush";
import { type Color, css, mix, WHITE } from "@/stage/drawing/color";
import { FULL_TURN, type Point } from "@/stage/drawing/numbers";
import { soft } from "@/stage/performers/modelling";

import { type BandColors, clothOf, underLamps } from "./light";

export function oval(paint: Paint, x: number, y: number, radiusX: number, radiusY: number, fill: string, turn = 0): void {
  paint.fillStyle = fill;
  paint.beginPath();
  paint.ellipse(x, y, radiusX, radiusY, turn, 0, FULL_TURN);
  paint.fill();
}

/** A stick, a stand or a strap through these points. */
export function rod(paint: Paint, points: readonly Point[], width: number, color: string): void {
  paint.strokeStyle = color;
  paint.lineWidth = width;
  paint.lineCap = "round";
  paint.lineJoin = "round";
  paint.beginPath();
  points.forEach(([x, y], index) => (index ? paint.lineTo(x, y) : paint.moveTo(x, y)));
  paint.stroke();
}

/** Where the lamps lie on something round and polished, from its left side to its right. */
const POLISH = [
  [0, 0.25, 0],
  [0.16, 0.75, 0],
  [0.27, 1, 0.5],
  [0.36, 0.95, 0.06],
  [0.66, 0.45, 0],
  [0.86, 0.12, 0],
  [1, 0.4, 0.1],
] as const;

/** Lacquer over this colour, on a shell between two sides. */
export function lacquer(paint: Paint, colors: BandColors, color: Color, from: number, to: number): CanvasGradient {
  const { bright, shade } = clothOf(colors, color);
  const shell = paint.createLinearGradient(from, 0, to, 0);
  for (const [stop, brightness, shine] of POLISH) {
    shell.addColorStop(stop, css(mix(mix(shade, bright, brightness), WHITE, shine * colors.brightness)));
  }
  return shell;
}

/** A pole on three feet. */
export function tripod(paint: Paint, { chrome }: BandColors, x: number, top: number, spread = 0.055): void {
  rod(
    paint,
    [
      [x, top],
      [x, -0.05],
    ],
    0.008,
    chrome,
  );
  rod(
    paint,
    [
      [x - spread, -0.004],
      [x, -0.085],
      [x + spread, -0.004],
    ],
    0.0075,
    chrome,
  );
}

const CYMBAL_RINGS = [0.9, 0.72, 0.54, 0.36] as const;

/** Bronze, with the grooves of a lathe and two streaks of light. */
export function cymbal(paint: Paint, colors: BandColors, x: number, y: number, radius: number, tilt: number): void {
  const { brass, brassShade } = colors;
  paint.save();
  paint.translate(x, y);
  paint.rotate(tilt);
  oval(paint, 0, 0.005, radius, radius * 0.17, brassShade);
  const bronze = paint.createLinearGradient(-radius, 0, radius, 0);
  const [dark, bright] = [underLamps(colors, [150, 98, 38], 0.15), underLamps(colors, [250, 208, 118], 0.2)];
  const glint = mix(bright, WHITE, 0.55 * colors.brightness);
  for (const [stop, color] of [
    [0, dark],
    [0.2, bright],
    [0.3, glint],
    [0.42, bright],
    [0.62, dark],
    [0.78, glint],
    [0.88, bright],
    [1, dark],
  ] as const)
    bronze.addColorStop(stop, css(color));
  oval(paint, 0, 0, radius, radius * 0.15, brass);
  paint.fillStyle = bronze;
  paint.beginPath();
  paint.ellipse(0, 0, radius, radius * 0.15, 0, 0, FULL_TURN);
  paint.fill();
  paint.strokeStyle = css(dark, 0.4);
  paint.lineWidth = 0.0012;
  paint.beginPath();
  for (const ring of CYMBAL_RINGS) {
    paint.moveTo(radius * ring, 0);
    paint.ellipse(0, 0, radius * ring, radius * 0.15 * ring, 0, 0, FULL_TURN);
  }
  paint.stroke();
  oval(paint, 0, -0.007, radius * 0.22, 0.009, css(bright));
  oval(paint, 0, -0.014, 0.005, 0.006, colors.chrome);
  paint.restore();
}

const GRILLE: Color = [58, 50, 54];
const AMPLIFIER_BACK: Color = [22, 17, 21];
const KNOBS = 6;

/** A combo amplifier: a grille, a row of knobs, and a lamp that says it is on. */
export function amplifier(paint: Paint, colors: BandColors, x: number, width: number, height: number): void {
  const top = -height;
  paint.fillStyle = lacquer(paint, colors, AMPLIFIER_BACK, x, x + width);
  paint.beginPath();
  paint.roundRect(x, top, width, height, 0.012);
  paint.fill();
  const panel = height * 0.2;
  paint.fillStyle = css(underLamps(colors, [196, 184, 168], 0.18));
  paint.fillRect(x + 0.01, top + 0.012, width - 0.02, panel - 0.01);
  paint.fillStyle = css(underLamps(colors, GRILLE, 0.16));
  paint.fillRect(x + 0.012, top + panel + 0.01, width - 0.024, height - panel - 0.024);
  const middle = [x + width / 2, top + panel + (height - panel) / 2] as const;
  soft(paint, middle[0], middle[1], width * 0.4, height * 0.32, AMPLIFIER_BACK, 0.9);
  soft(paint, middle[0] - width * 0.1, middle[1] - height * 0.08, width * 0.14, height * 0.1, mix(GRILLE, WHITE, 0.3), 0.3);
  paint.fillStyle = colors.black;
  paint.beginPath();
  for (let knob = 0; knob < KNOBS; knob += 1) {
    const knobX = x + 0.024 + ((width - 0.07) * knob) / (KNOBS - 1);
    paint.moveTo(knobX + 0.0052, top + panel * 0.55);
    paint.arc(knobX, top + panel * 0.55, 0.0052, 0, FULL_TURN);
  }
  paint.fill();
  oval(paint, x + width - 0.02, top + panel * 0.55, 0.0045, 0.0045, "#ff6a4a");
  soft(paint, x + width - 0.02, top + panel * 0.55, 0.018, 0.018, [255, 110, 70], 0.6);
}

/** A microphone on a stand with a boom, for a horn or a string that has no amplifier. */
export function boomMicrophone(paint: Paint, colors: BandColors, foot: number, [x, y]: Point): void {
  const joint: Point = [foot, y - 0.02];
  tripod(paint, colors, foot, joint[1]);
  rod(paint, [[foot + (foot - x) * 0.35, joint[1] + 0.03], joint, [x, y]], 0.0068, colors.black);
  const away = Math.atan2(y - joint[1], x - joint[0]);
  rod(
    paint,
    [
      [x - Math.cos(away) * 0.03, y - Math.sin(away) * 0.03],
      [x, y],
    ],
    0.013,
    colors.black,
  );
  oval(paint, x, y, 0.0125, 0.0125, colors.chrome);
}

/** The strings of a neck, from its nut to its bridge. */
export function strings(paint: Paint, { chrome }: BandColors, from: number, to: number, count: number, spread: number): void {
  paint.strokeStyle = chrome;
  paint.lineWidth = 0.0015;
  paint.beginPath();
  for (let string = 0; string < count; string += 1) {
    const y = spread * ((string / (count - 1)) * 2 - 1);
    paint.moveTo(from, y * 0.72);
    paint.lineTo(to, y);
  }
  paint.stroke();
}

/** A fretted neck along the x axis, from the body to the nut, and its dots. */
export function fretboard(paint: Paint, colors: BandColors, from: number, to: number, half: number, wood: string): void {
  paint.fillStyle = wood;
  paint.beginPath();
  paint.moveTo(from, -half);
  paint.lineTo(to, -half * 0.8);
  paint.lineTo(to, half * 0.8);
  paint.lineTo(from, half);
  paint.closePath();
  paint.fill();
  paint.strokeStyle = colors.chrome;
  paint.lineWidth = 0.0014;
  paint.beginPath();
  // Every fret is a little closer to the next one, as the notes are.
  let place = to;
  for (let fret = 0; fret < 17; fret += 1) {
    place += (from - place) * 0.095;
    paint.moveTo(place, -half * 0.86);
    paint.lineTo(place, half * 0.86);
  }
  paint.stroke();
}

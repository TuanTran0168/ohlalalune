/** Shapes that more than one scenery uses. */
import type { Scene } from "@ohlalalune/contracts";

import type { Paint } from "@/stage/drawing/brush";
import { type Color, css, mix } from "@/stage/drawing/color";
import { FULL_TURN } from "@/stage/drawing/numbers";
import type { Random } from "@/stage/drawing/random";
import type { Frame } from "@/stage/room/frame";
import type { Rectangle } from "@/stage/room/layout";

export function fillSky(paint: Paint, width: number, height: number, stops: readonly string[]): void {
  const sky = paint.createLinearGradient(0, 0, 0, height);
  stops.forEach((color, index) => sky.addColorStop(index / (stops.length - 1), color));
  paint.fillStyle = sky;
  paint.fillRect(0, 0, width, height);
}

export function halo(paint: Paint, x: number, y: number, radius: number, color: Color, alpha: number): void {
  const light = paint.createRadialGradient(x, y, 0, x, y, radius);
  light.addColorStop(0, css(color, alpha));
  light.addColorStop(0.4, css(color, alpha * 0.35));
  light.addColorStop(1, css(color, 0));
  paint.fillStyle = light;
  paint.fillRect(x - radius, y - radius, radius * 2, radius * 2);
}

export function paintStars(paint: Paint, random: Random, width: number, height: number, count: number): void {
  for (let index = 0; index < count; index += 1) {
    paint.fillStyle = css([230, 236, 255], 0.2 + random() * 0.6);
    paint.beginPath();
    paint.arc(random() * width, random() * height, 0.4 + random() * 1, 0, FULL_TURN);
    paint.fill();
  }
}

const MOON_LIGHT: Color = [244, 236, 210];
const HALF_MOON = 0.5;

/** The moon with its real phase on the evening of the show. */
export function paintMoon(paint: Paint, moon: Scene["moon"], x: number, horizon: number, radius: number, sky: string): void {
  const y = horizon * (1 - moon.altitude);
  const lit = 1 - Math.abs(moon.phase - HALF_MOON) * 2;
  halo(paint, x, y, radius * 6, MOON_LIGHT, 0.1 + lit * 0.4);
  paint.fillStyle = sky;
  paint.beginPath();
  paint.arc(x, y, radius, 0, FULL_TURN);
  paint.fill();
  // The lit side is half a circle; an ellipse adds to it or takes from it.
  const isGrowing = moon.phase < HALF_MOON;
  const bulge = Math.cos(moon.phase * FULL_TURN);
  paint.save();
  paint.translate(x, y);
  if (!isGrowing) paint.scale(-1, 1);
  paint.fillStyle = css(MOON_LIGHT);
  paint.beginPath();
  paint.arc(0, 0, radius, -Math.PI / 2, Math.PI / 2);
  paint.ellipse(0, 0, Math.abs(bulge) * radius, radius, 0, Math.PI / 2, -Math.PI / 2, bulge > 0);
  paint.fill();
  paint.restore();
}

export function paintRidge(paint: Paint, random: Random, width: number, base: number, rise: number, color: string): void {
  const steps = 14;
  paint.fillStyle = color;
  paint.beginPath();
  paint.moveTo(0, base);
  for (let step = 0; step <= steps; step += 1) paint.lineTo((step / steps) * width, base - rise * (0.4 + random() * 0.6));
  paint.lineTo(width, base);
  paint.closePath();
  paint.fill();
}

export function paintPine(paint: Paint, x: number, base: number, height: number, color: string): void {
  paint.fillStyle = color;
  paint.fillRect(x - height * 0.015, base - height * 0.2, height * 0.03, height * 0.2);
  const layers = 6;
  for (let layer = 0; layer < layers; layer += 1) {
    const top = base - height + (layer * height * 0.82) / layers;
    const half = height * (0.05 + layer * 0.028);
    paint.beginPath();
    paint.moveTo(x, top);
    paint.lineTo(x + half, top + height * 0.24);
    paint.lineTo(x - half, top + height * 0.24);
    paint.closePath();
    paint.fill();
  }
}

export function paintLantern(paint: Paint, x: number, y: number, size: number, silk: readonly [string, string, string]): void {
  halo(paint, x, y, size * 4, [255, 160, 100], 0.55);
  const light = paint.createRadialGradient(x - size * 0.2, y, 2, x, y, size * 1.25);
  silk.forEach((color, index) => light.addColorStop([0, 0.6, 1][index] ?? 1, color));
  paint.fillStyle = light;
  paint.beginPath();
  paint.ellipse(x, y, size * 1.12, size, 0, 0, FULL_TURN);
  paint.fill();
  paint.strokeStyle = "#4a101944";
  paint.lineWidth = 1.5;
  for (const rib of [0.35, 0.75]) {
    paint.beginPath();
    paint.ellipse(x, y, size * 1.12 * rib, size, 0, 0, FULL_TURN);
    paint.stroke();
  }
  paint.fillStyle = "#c98a4e";
  paint.fillRect(x - size * 0.35, y - size * 1.1, size * 0.7, size * 0.16);
  paint.fillRect(x - size * 0.35, y + size * 0.95, size * 0.7, size * 0.16);
  paint.fillRect(x - 1.5, y + size * 1.1, 3, size * 0.8);
}

/** Bulbs on a sagging wire. They stay lit during the blackout, only dimmer. */
export function drawStringLights(frame: Frame, fromY: number, sag: number, color: Color, strands = 2): void {
  const { brush, drift, layout, mood } = frame;
  const { paint } = brush;
  const bulbs = Math.max(8, Math.round(layout.width / 70));
  const brightness = 0.25 + mood.house * 0.6 + mood.stage * 0.25;
  for (let strand = 0; strand < strands; strand += 1) {
    const y = fromY + strand * sag * 0.6;
    const depth = sag * (strand % 2 ? 1.5 : 1);
    paint.strokeStyle = "#0a080899";
    paint.lineWidth = 1.5;
    paint.beginPath();
    paint.moveTo(0, y);
    paint.quadraticCurveTo(layout.width / 2, y + depth * 2, layout.width, y);
    paint.stroke();
    for (let index = 0; index <= bulbs; index += 1) {
      const share = (index + strand * 0.5) / bulbs;
      const x = share * layout.width;
      const bulbY = y + depth * 4 * share * (1 - share) + 5;
      const twinkle = brightness * (0.85 + 0.15 * Math.sin(drift * 1.3 + index * 2 + strand));
      brush.addLight(() => brush.glow(x, bulbY, 20, 20, color, twinkle * 0.7));
      brush.dot(x, bulbY, 2.6, css(mix([90, 60, 40], [255, 240, 210], twinkle)));
    }
  }
}

/** Fills the band around the screen and leaves the screen itself untouched. */
export function drawBorder(paint: Paint, screen: Rectangle, thickness: number, fill: string | CanvasGradient): void {
  paint.fillStyle = fill;
  paint.beginPath();
  paint.rect(screen.x - thickness, screen.y - thickness, screen.width + thickness * 2, screen.height + thickness * 2);
  paint.rect(screen.x, screen.y, screen.width, screen.height);
  paint.fill("evenodd");
}

export function drawScreenLight({ brush, mood }: Frame, screen: Rectangle, color: Color): void {
  brush.addLight(() =>
    brush.glow(
      screen.x + screen.width / 2,
      screen.y + screen.height / 2,
      screen.width * 0.85,
      screen.height * 0.95,
      color,
      0.18 + 0.2 * mood.stage,
    ),
  );
}

/** A door as it is usually painted, next to its own height. */
export const DOOR_SHAPE = { width: 0.62, height: 1 };

export function paintDoor(
  paint: Paint,
  x: number,
  ground: number,
  height: number,
  colors: { frame: string; leaf: string; light: [string, string] },
): void {
  const width = height * DOOR_SHAPE.width;
  const left = x - width / 2;
  const top = ground - height;
  halo(paint, x, ground - height / 2, height * 1.7, [255, 170, 100], 0.5);
  paint.fillStyle = colors.frame;
  paint.fillRect(left - 13, top - 13, width + 26, height + 13);
  fillRectangle(paint, left, top, width, height, colors.light);
  paint.fillStyle = colors.leaf;
  for (const leaf of [0, 1]) {
    const leafX = left + (leaf * width) / 2;
    const leafWidth = width / 2;
    paint.fillRect(leafX, top, 8, height);
    paint.fillRect(leafX + leafWidth - 8, top, 8, height);
    paint.fillRect(leafX, top, leafWidth, 9);
    paint.fillRect(leafX, ground - height * 0.3, leafWidth, height * 0.3);
    paint.fillRect(leafX, top + height * 0.22, leafWidth, 6);
    paint.fillRect(leafX, top + height * 0.46, leafWidth, 6);
    paint.fillRect(leafX + leafWidth / 2 - 2, top, 4, height * 0.7);
  }
  paint.fillStyle = "#e9b36c";
  for (const side of [-1, 1]) {
    paint.beginPath();
    paint.arc(x + side * 13, ground - height * 0.36, 4.5, 0, FULL_TURN);
    paint.fill();
  }
}

export function fillRectangle(
  paint: Paint,
  x: number,
  y: number,
  width: number,
  height: number,
  colors: readonly [string, string],
): void {
  const fill = paint.createLinearGradient(0, y, 0, y + height);
  fill.addColorStop(0, colors[0]);
  fill.addColorStop(1, colors[1]);
  paint.fillStyle = fill;
  paint.fillRect(x, y, width, height);
}

/** How tall a door may be so that it fits every window. */
export const doorHeight = (width: number, height: number) => Math.min(height * 0.36, width * 0.62);

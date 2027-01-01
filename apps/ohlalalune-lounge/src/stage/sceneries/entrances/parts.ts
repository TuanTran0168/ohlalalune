/** What the entrances are built with. */
import type { Brush, Paint } from "@/stage/drawing/brush";
import { CANDLE, type Color, css, mix, WHITE } from "@/stage/drawing/color";
import { FULL_TURN } from "@/stage/drawing/numbers";
import type { Random } from "@/stage/drawing/random";
import { dot, paintBlossom } from "@/stage/sceneries/openAir";
import { fillRectangle, halo } from "@/stage/sceneries/pieces";
import type { DoorPlace } from "@/stage/sceneries/scenery";

export const SIDES = [-1, 1] as const;

/** The outline of a way in, `margin` pixels outside of it. */
export function outlineDoor(paint: Paint, { ground, top, width, x }: DoorPlace, isArched = false, margin = 0): void {
  const half = width / 2 + margin;
  paint.beginPath();
  paint.moveTo(x - half, ground);
  if (isArched) paint.arc(x, top + width / 2, half, Math.PI, 0);
  else {
    paint.lineTo(x - half, top - margin);
    paint.lineTo(x + half, top - margin);
  }
  paint.lineTo(x + half, ground);
}

/** Steps up to the door, wider towards the street. */
export function paintSteps(
  paint: Paint,
  { ground, street, unit, width, x }: DoorPlace,
  count: number,
  spread: number,
  colors: readonly [string, string],
): void {
  const rise = (street - ground) / count;
  for (let step = 0; step < count; step += 1) {
    const half = width / 2 + unit * (0.06 + (spread * (step + 1)) / count);
    fillRectangle(paint, x - half, ground + step * rise, half * 2, rise + 1, colors);
    paint.fillStyle = "#ffffff1c";
    paint.fillRect(x - half, ground + step * rise, half * 2, Math.max(1, rise * 0.16));
  }
}

/** A line of leaves with flowers between them, from one point to the next. */
export function paintLeavesAlong(
  paint: Paint,
  random: Random,
  points: readonly (readonly [x: number, y: number])[],
  size: number,
  leaves: readonly Color[],
  petals: readonly Color[],
  blossoms = 0.16,
): void {
  for (const [from, to] of points.slice(1).map((point, index) => [points[index] ?? point, point] as const)) {
    const length = Math.hypot(to[0] - from[0], to[1] - from[1]);
    const count = Math.max(1, Math.round((length / size) * 2.4));
    for (let index = 0; index <= count; index += 1) {
      const share = index / count;
      const x = from[0] + (to[0] - from[0]) * share + (random() - 0.5) * size * 1.3;
      const y = from[1] + (to[1] - from[1]) * share + (random() - 0.5) * size * 1.3;
      const leaf = leaves[Math.floor(random() * leaves.length)];
      if (leaf) paintLeaf(paint, x, y, size * (0.5 + random() * 0.4), random() * FULL_TURN, leaf);
      const petal = petals[Math.floor(random() * petals.length)];
      if (petal && random() < blossoms) paintBlossom(paint, x, y, size * 0.34, petal);
    }
  }
}

function paintLeaf(paint: Paint, x: number, y: number, size: number, angle: number, color: Color): void {
  paint.save();
  paint.translate(x, y);
  paint.rotate(angle);
  paint.fillStyle = css(color);
  paint.beginPath();
  paint.ellipse(0, 0, size, size * 0.48, 0, 0, FULL_TURN);
  paint.ellipse(size * 0.3, size * 0.5, size * 0.7, size * 0.34, 0.8, 0, FULL_TURN);
  paint.fill();
  paint.restore();
}

/** A tube of light: a wide glow, the colour, and a white core. */
export function strokeNeon(paint: Paint, color: Color, thickness: number, alpha: number, outline: () => void): void {
  paint.save();
  paint.lineCap = "round";
  paint.lineJoin = "round";
  for (const [width, light, strength] of [
    [thickness * 4.2, 0, 0.14],
    [thickness * 2.1, 0.1, 0.3],
    [thickness, 0.5, 1],
  ] as const) {
    paint.strokeStyle = css(mix(color, WHITE, light), strength * alpha);
    paint.lineWidth = width;
    paint.beginPath();
    outline();
    paint.stroke();
  }
  paint.restore();
}

/** A lamp on a wall, between two caps of brass. */
export function paintWallLamp(paint: Paint, x: number, y: number, size: number, light: Color): void {
  halo(paint, x, y, size * 4.5, light, 0.6);
  paint.fillStyle = css(mix(light, WHITE, 0.55));
  paint.beginPath();
  paint.roundRect(x - size * 0.32, y - size * 0.6, size * 0.64, size * 1.2, size * 0.3);
  paint.fill();
  paint.fillStyle = "#8a5a2c";
  paint.fillRect(x - size * 0.4, y - size * 0.74, size * 0.8, size * 0.18);
  paint.fillRect(x - size * 0.4, y + size * 0.56, size * 0.8, size * 0.18);
}

/** Two boards that are nailed to a door crosswise are enough to tell that somebody made it. */
export function paintBoards(paint: Paint, place: DoorPlace, count: number, colors: readonly [string, string], gap: string): void {
  const board = place.width / count;
  fillRectangle(paint, place.x - place.width / 2, place.top, place.width, place.height, colors);
  paint.fillStyle = gap;
  for (let index = 1; index < count; index += 1)
    paint.fillRect(place.x - place.width / 2 + index * board - 1, place.top, index === count / 2 ? 3 : 1.6, place.height);
}

export function paintHandles(paint: Paint, { ground, height, unit, x }: DoorPlace, color: string): void {
  paint.fillStyle = color;
  for (const side of SIDES) {
    paint.beginPath();
    paint.roundRect(x + side * unit * 0.045 - unit * 0.011, ground - height * 0.5, unit * 0.022, unit * 0.15, unit * 0.011);
    paint.fill();
  }
}

/** A flame that never repeats itself exactly, and never jumps. */
export function drawFlame(brush: Brush, x: number, y: number, size: number, drift: number): void {
  const { paint } = brush;
  const breath = 1 + Math.sin(drift * 3.1 + x) * 0.05 + Math.sin(drift * 7.3 + x) * 0.03;
  brush.addLight(() => brush.glow(x, y - size * 0.4, size * 3.4 * breath, size * 2.8 * breath, CANDLE, 0.6));
  for (const [width, height, color, speed] of [
    [0.44, 1, "#ff7a2ecc", 4.1],
    [0.3, 0.76, "#ffb347", 5.3],
    [0.15, 0.46, "#fff0c0", 6.7],
  ] as const) {
    const lean = Math.sin(drift * speed + x) * size * 0.09;
    const tall = size * height * (1 + Math.sin(drift * speed * 1.3) * 0.08);
    paint.fillStyle = color;
    paint.beginPath();
    paint.moveTo(x - size * width, y);
    paint.bezierCurveTo(x - size * width, y - tall * 0.5, x + lean * 0.4, y - tall * 0.6, x + lean, y - tall);
    paint.bezierCurveTo(x + lean * 0.4, y - tall * 0.5, x + size * width, y - tall * 0.5, x + size * width, y);
    paint.quadraticCurveTo(x, y + size * 0.14, x - size * width, y);
    paint.fill();
  }
}

/** Bulbs on a line that hangs between two points. They breathe one after the other. */
export function drawBulbs(
  brush: Brush,
  drift: number,
  [fromX, fromY]: readonly [number, number],
  [toX, toY]: readonly [number, number],
  { color, count, sag, size }: { color: Color; count: number; sag: number; size: number },
): void {
  const { paint } = brush;
  const at = (share: number) =>
    [fromX + (toX - fromX) * share, fromY + (toY - fromY) * share + sag * 4 * share * (1 - share)] as const;
  paint.strokeStyle = "#0a0808aa";
  paint.lineWidth = Math.max(1, size * 0.3);
  paint.beginPath();
  for (let step = 0; step <= 12; step += 1) paint.lineTo(...at(step / 12));
  paint.stroke();
  for (let index = 0; index < count; index += 1) {
    const [x, y] = at((index + 0.5) / count);
    const shine = 0.72 + 0.28 * Math.sin(drift * 1.3 + index * 1.9);
    brush.addLight(() => brush.glow(x, y + size, size * 6, size * 6, color, 0.5 * shine));
    dot(paint, x, y + size, size, css(mix(color, WHITE, 0.5), 0.6 + 0.4 * shine));
  }
}

/** The path that leads to the door, with a little light on it. */
export function paintPath(paint: Paint, { ground, street, unit, width, x }: DoorPlace, color: Color, far = 0.5): void {
  const rise = Math.max(unit * 0.16, street - ground);
  const light = paint.createLinearGradient(0, street - rise, 0, street);
  light.addColorStop(0, css(color, 0.5));
  light.addColorStop(1, css(color, 0.95));
  paint.fillStyle = light;
  paint.beginPath();
  paint.moveTo(x - width * 0.5 * far, street - rise);
  paint.lineTo(x + width * 0.5 * far, street - rise);
  paint.lineTo(x + width * 0.62, street);
  paint.lineTo(x - width * 0.62, street);
  paint.fill();
}

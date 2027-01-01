import type { Paint } from "@/stage/drawing/brush";
import { type Color, css } from "@/stage/drawing/color";
import { clamp, FULL_TURN } from "@/stage/drawing/numbers";
import { createRandom, type Random } from "@/stage/drawing/random";
import type { Frame } from "@/stage/room/frame";
import type { Layout } from "@/stage/room/layout";

const FULL_SIZE_FROM_HEIGHT = 560;
const SMALLEST_SCALE = 0.35;

/** Small things have their full size in a room, and less on a small picture of it. */
export const scaleOf = ({ usable }: Layout): number => clamp(usable / FULL_SIZE_FROM_HEIGHT, SMALLEST_SCALE, 1);

export function dot(paint: Paint, x: number, y: number, radius: number, fill: string): void {
  paint.fillStyle = fill;
  paint.beginPath();
  paint.arc(x, y, radius, 0, FULL_TURN);
  paint.fill();
}

/** The path of a star that stands on two legs. */
export function traceStar(paint: Paint, x: number, y: number, radius: number, inner = 0.42): void {
  const TIPS = 5;
  paint.beginPath();
  for (let corner = 0; corner < TIPS * 2; corner += 1) {
    const reach = corner % 2 ? radius * inner : radius;
    const angle = (corner / (TIPS * 2)) * FULL_TURN - FULL_TURN / 4;
    paint.lineTo(x + Math.cos(angle) * reach, y + Math.sin(angle) * reach);
  }
  paint.closePath();
}

/** Nothing hangs over the middle, where the screen is. */
const FREE_MIDDLE = 0.34;
const CORD = "#1c100c";

/** Hangs small things on cords of different lengths, from one side to the other. */
export function hangAlong(
  paint: Paint,
  { headerHeight, height, width }: Layout,
  random: Random,
  look: { distance: number; size: number; scale: number },
  draw: (x: number, y: number, size: number, index: number) => void,
): void {
  const { distance, scale } = look;
  const count = Math.max(4, Math.round(width / (distance * scale)));
  for (let index = 0; index < count; index += 1) {
    const share = (index + 0.5) / count;
    if (Math.abs(share - 0.5) < FREE_MIDDLE / 2) continue;
    const size = look.size * (1 + random() * 0.4) * scale;
    const x = share * width;
    const y = headerHeight * scale + height * 0.06 * random() + size * 0.4;
    paint.fillStyle = CORD;
    paint.fillRect(x - 0.75, 0, 1.5, y - size * 0.6);
    draw(x, y, size, index);
  }
}

/** Branches that reach in from both upper corners. */
export function reachIn(
  paint: Paint,
  { height, width }: Layout,
  random: Random,
  look: { color: string; scale: number },
  onTip: (x: number, y: number) => void,
): void {
  const length = Math.min(width * 0.085, height * 0.1);
  for (const isLeft of [true, false]) {
    const twig = {
      x: isLeft ? -6 : width + 6,
      y: 30 * look.scale,
      angle: isLeft ? 0.22 : FULL_TURN / 2 - 0.22,
      length,
      width: 6 * look.scale,
      forks: 3,
    };
    paintBranch(paint, random, twig, look.color, onTip);
  }
}

/** A ribbon tied in a bow. */
export function paintBow(paint: Paint, x: number, y: number, size: number, silk: string, shade: string): void {
  for (const lean of [-1, 1]) {
    paint.fillStyle = shade;
    paint.beginPath();
    paint.moveTo(x, y);
    paint.quadraticCurveTo(x + lean * size * 0.3, y + size * 0.6, x + lean * size * 0.55, y + size * 1.25);
    paint.lineTo(x + lean * size * 0.25, y + size * 1.15);
    paint.closePath();
    paint.fill();
    paint.fillStyle = silk;
    paint.beginPath();
    paint.moveTo(x, y);
    paint.bezierCurveTo(x + lean * size * 0.5, y - size * 0.8, x + lean * size * 1.2, y - size * 0.4, x + lean * size, y);
    paint.bezierCurveTo(x + lean * size * 1.1, y + size * 0.45, x + lean * size * 0.5, y + size * 0.4, x, y);
    paint.fill();
  }
  dot(paint, x, y, size * 0.2, shade);
}

interface Twig {
  x: number;
  y: number;
  angle: number;
  length: number;
  width: number;
  /** How many times it still divides. */
  forks: number;
}

/** Grows a branch and calls `onTip` wherever something may bloom. */
export function paintBranch(
  paint: Paint,
  random: Random,
  twig: Twig,
  color: string,
  onTip: (x: number, y: number) => void,
): void {
  const { angle, forks, length, width, x, y } = twig;
  const endX = x + Math.cos(angle) * length;
  const endY = y + Math.sin(angle) * length;
  paint.strokeStyle = color;
  paint.lineWidth = width;
  paint.lineCap = "round";
  paint.beginPath();
  paint.moveTo(x, y);
  paint.quadraticCurveTo(x + Math.cos(angle + 0.25) * length * 0.5, y + Math.sin(angle + 0.25) * length * 0.5, endX, endY);
  paint.stroke();
  onTip(endX, endY);
  if (forks === 0) return;
  onTip((x + endX) / 2, (y + endY) / 2);
  const children = random() < 0.35 ? 3 : 2;
  for (let child = 0; child < children; child += 1) {
    const turn = (child - (children - 1) / 2) * (0.6 + random() * 0.4) + (random() - 0.5) * 0.3;
    const next = {
      x: endX,
      y: endY,
      angle: angle + turn,
      length: length * (0.6 + random() * 0.18),
      width: Math.max(0.8, width * 0.62),
      forks: forks - 1,
    };
    paintBranch(paint, random, next, color, onTip);
  }
}

const PETALS = 5;

export function paintBlossom(paint: Paint, x: number, y: number, size: number, petal: string, heart: string, turn: number): void {
  for (let index = 0; index < PETALS; index += 1) {
    const angle = turn + (index / PETALS) * FULL_TURN;
    dot(paint, x + Math.cos(angle) * size * 0.55, y + Math.sin(angle) * size * 0.55, size * 0.5, petal);
  }
  dot(paint, x, y, size * 0.28, heart);
}

const random = createRandom(2412);
const FLAKES = Array.from({ length: 90 }, () => ({ x: random(), y: random(), speed: 0.6 + random() * 0.8, size: random() }));

/** Flakes or petals that sink slowly behind the audience. */
export function drawFalling(frame: Frame, color: Color, look: { size: number; flatness: number; speed: number }): void {
  const { brush, drift, layout } = frame;
  const { paint } = brush;
  const scale = scaleOf(layout);
  paint.fillStyle = css(color, 0.8);
  for (const flake of FLAKES) {
    const y = ((flake.y + drift * look.speed * flake.speed) % 1) * layout.lipY;
    const x = (flake.x + Math.sin(drift * 0.4 + flake.y * 30) * 0.02) * layout.width;
    const size = look.size * scale * (0.5 + flake.size * 0.8);
    paint.beginPath();
    paint.ellipse(x, y, size, size * look.flatness, drift * flake.speed + flake.x * 9, 0, FULL_TURN);
    paint.fill();
  }
}

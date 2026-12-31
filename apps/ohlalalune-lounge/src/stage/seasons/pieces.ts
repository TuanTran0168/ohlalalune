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

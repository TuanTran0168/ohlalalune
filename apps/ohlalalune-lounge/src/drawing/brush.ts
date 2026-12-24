import { type Color, css } from "./color";
import { clamp, FULL_TURN } from "./numbers";

export type Paint = CanvasRenderingContext2D;

export interface Layer {
  readonly canvas: HTMLCanvasElement;
  readonly paint: Paint;
}

export function createLayer(width: number, height: number, ratio: number): Layer {
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(width * ratio));
  canvas.height = Math.max(1, Math.round(height * ratio));
  const paint = canvas.getContext("2d");
  if (!paint) throw new Error("this browser cannot draw");
  paint.scale(ratio, ratio);
  return { canvas, paint };
}

const SPRITE_SIZE = 128;
const SPRITE_LIMIT = 160;
/** Colours closer than this share a sprite. */
const COLOR_STEP = 12;

/** Draws light. Glows are cached sprites, because gradients are slow to build. */
export class Brush {
  private readonly glows = new Map<string, HTMLCanvasElement>();

  constructor(readonly paint: Paint) {}

  /** Everything drawn by `draw` adds light instead of covering. */
  addLight(draw: () => void): void {
    this.paint.globalCompositeOperation = "lighter";
    draw();
    this.paint.globalCompositeOperation = "source-over";
  }

  glow(x: number, y: number, radiusX: number, radiusY: number, color: Color, alpha: number): void {
    if (alpha <= 0.004) return;
    this.paint.globalAlpha = clamp(alpha, 0, 1);
    this.paint.drawImage(this.glowSprite(color), x - radiusX, y - radiusY, radiusX * 2, radiusY * 2);
    this.paint.globalAlpha = 1;
  }

  beam(fromX: number, fromY: number, toX: number, toY: number, spread: number, color: Color, alpha: number): void {
    if (alpha <= 0.005) return;
    const { paint } = this;
    const gradient = paint.createLinearGradient(fromX, fromY, toX, toY);
    gradient.addColorStop(0, css(color, alpha));
    gradient.addColorStop(0.65, css(color, alpha * 0.32));
    gradient.addColorStop(1, css(color, 0));
    paint.fillStyle = gradient;
    paint.beginPath();
    paint.moveTo(fromX - 4, fromY);
    paint.lineTo(fromX + 4, fromY);
    paint.lineTo(toX + spread, toY);
    paint.lineTo(toX - spread, toY);
    paint.closePath();
    paint.fill();
  }

  dot(x: number, y: number, radius: number, fill: string): void {
    this.paint.fillStyle = fill;
    this.paint.beginPath();
    this.paint.arc(x, y, radius, 0, FULL_TURN);
    this.paint.fill();
  }

  private glowSprite(color: Color): HTMLCanvasElement {
    const tint = color.map((channel) => Math.round(channel / COLOR_STEP) * COLOR_STEP) as unknown as Color;
    const key = tint.join();
    const known = this.glows.get(key);
    if (known) return known;
    if (this.glows.size > SPRITE_LIMIT) this.glows.clear();
    const { canvas, paint } = createLayer(SPRITE_SIZE, SPRITE_SIZE, 1);
    const middle = SPRITE_SIZE / 2;
    const gradient = paint.createRadialGradient(middle, middle, 0, middle, middle, middle);
    for (const [stop, alpha] of [
      [0, 1],
      [0.25, 0.48],
      [0.6, 0.12],
      [1, 0],
    ] as const) {
      gradient.addColorStop(stop, css(tint, alpha));
    }
    paint.fillStyle = gradient;
    paint.fillRect(0, 0, SPRITE_SIZE, SPRITE_SIZE);
    this.glows.set(key, canvas);
    return canvas;
  }
}

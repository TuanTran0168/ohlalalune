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
const BEAM_HALF = 32;
const BEAM_LENGTH = 128;
/** How wide a beam is where it leaves the lamp, as a share of its end. */
const BEAM_START = 0.16;
/** Colours closer than this share a sprite. */
const COLOR_STEP = 12;

/** Draws light. Glows are cached sprites, because gradients are slow to build. */
export class Brush {
  private readonly glows = new Map<string, HTMLCanvasElement>();
  private readonly beams = new Map<string, HTMLCanvasElement>();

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

  /** Light in the haze, from a lamp to where it points. Its edges are soft, and it ends before the floor. */
  beam(fromX: number, fromY: number, toX: number, toY: number, spread: number, color: Color, alpha: number): void {
    if (alpha <= 0.005) return;
    const { paint } = this;
    paint.save();
    // One picture is pulled into the shape of every beam: its middle goes from the lamp to the target.
    paint.transform(spread / BEAM_HALF, 0, (toX - fromX) / BEAM_LENGTH, (toY - fromY) / BEAM_LENGTH, fromX, fromY);
    paint.globalAlpha = clamp(alpha, 0, 1);
    paint.drawImage(this.beamSprite(color), -BEAM_HALF, 0);
    paint.restore();
  }

  dot(x: number, y: number, radius: number, fill: string): void {
    this.paint.fillStyle = fill;
    this.paint.beginPath();
    this.paint.arc(x, y, radius, 0, FULL_TURN);
    this.paint.fill();
  }

  private glowSprite(color: Color): HTMLCanvasElement {
    return remembered(this.glows, color, paintGlow);
  }

  private beamSprite(color: Color): HTMLCanvasElement {
    return remembered(this.beams, color, paintBeam);
  }
}

function remembered(
  sprites: Map<string, HTMLCanvasElement>,
  color: Color,
  draw: (tint: Color) => HTMLCanvasElement,
): HTMLCanvasElement {
  const tint = color.map((channel) => Math.round(channel / COLOR_STEP) * COLOR_STEP) as unknown as Color;
  const key = tint.join();
  const known = sprites.get(key);
  if (known) return known;
  if (sprites.size > SPRITE_LIMIT) sprites.clear();
  const sprite = draw(tint);
  sprites.set(key, sprite);
  return sprite;
}

function paintGlow(tint: Color): HTMLCanvasElement {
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
  return canvas;
}

function paintBeam(tint: Color): HTMLCanvasElement {
  const { canvas, paint } = createLayer(BEAM_HALF * 2, BEAM_LENGTH, 1);
  for (let y = 0; y < BEAM_LENGTH; y += 1) {
    const way = y / BEAM_LENGTH;
    const half = BEAM_HALF * (BEAM_START + (1 - BEAM_START) * way);
    // The same light spreads over more air, and the haze swallows the rest.
    const strength = (1 - way) ** 1.4;
    const across = paint.createLinearGradient(BEAM_HALF - half, 0, BEAM_HALF + half, 0);
    across.addColorStop(0, css(tint, 0));
    across.addColorStop(0.3, css(tint, strength * 0.55));
    across.addColorStop(0.5, css(tint, strength));
    across.addColorStop(0.7, css(tint, strength * 0.55));
    across.addColorStop(1, css(tint, 0));
    paint.fillStyle = across;
    paint.fillRect(BEAM_HALF - half, y, half * 2, 1);
  }
  return canvas;
}

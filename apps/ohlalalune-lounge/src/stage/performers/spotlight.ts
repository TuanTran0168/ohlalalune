import { createLayer, type Layer, type Paint } from "@/stage/drawing/brush";
import { type Color, css, mix, WHITE } from "@/stage/drawing/color";
import type { Rectangle } from "@/stage/room/layout";

/** A canvas grows in steps, so that somebody who walks closer does not need a new one in every frame. */
const GROWS_BY = 96;
const SHADE: Color = [14, 5, 16];

export interface Lamp {
  color: Color;
  /** From 0, in the dark, to 1. */
  strength: number;
  /** Width of the bright edge, in pixels. */
  rim: number;
}

/**
 * People in the light of the lamps above them: bright on the head and the
 * shoulders, darker towards the floor, with a thin bright edge where the light
 * comes from behind. It is laid over whatever they are drawn with, so a new
 * singer or instrument gets it for free.
 */
export class Spotlight {
  private people: Layer | null = null;
  private edge: Layer | null = null;
  /** Where the people of the last picture were. */
  private last: Rectangle | null = null;

  get isNew(): boolean {
    return this.people === null;
  }

  light(target: Paint, box: Rectangle, lamp: Lamp, draw: (paint: Paint) => void): void {
    const ratio = target.getTransform().a;
    const width = Math.ceil((box.width * ratio) / GROWS_BY) * GROWS_BY;
    const height = Math.ceil((box.height * ratio) / GROWS_BY) * GROWS_BY;
    if (width <= 0 || height <= 0) return;
    if (this.people?.canvas.width !== width || this.people.canvas.height !== height) {
      this.people = createLayer(width, height, 1);
      this.edge = createLayer(width, height, 1);
    }
    const { edge, people } = this;
    if (!edge) return;
    people.paint.setTransform(1, 0, 0, 1, 0, 0);
    people.paint.clearRect(0, 0, width, height);
    people.paint.setTransform(ratio, 0, 0, ratio, -box.x * ratio, -box.y * ratio);
    people.paint.save();
    draw(people.paint);
    people.paint.restore();
    people.paint.setTransform(1, 0, 0, 1, 0, 0);

    const drawnHeight = box.height * ratio;
    this.drawEdge(edge, people.canvas, lamp, ratio, drawnHeight);
    shadePeople(people.paint, width, drawnHeight, lamp);
    people.paint.globalCompositeOperation = "lighter";
    people.paint.drawImage(edge.canvas, 0, 0);
    people.paint.globalCompositeOperation = "source-over";
    this.last = box;
    this.show(target, people, box);
  }

  /** Shows the last picture again. Returns false when there is none of this place. */
  repeat(target: Paint, box: Rectangle): boolean {
    const { last, people } = this;
    if (!people || !last) return false;
    if (last.x !== box.x || last.y !== box.y || last.width !== box.width || last.height !== box.height) return false;
    this.show(target, people, box);
    return true;
  }

  private show(target: Paint, { canvas }: Layer, { x, y }: Rectangle): void {
    const ratio = target.getTransform().a;
    target.drawImage(canvas, x, y, canvas.width / ratio, canvas.height / ratio);
  }

  /** What is left of the people when the same people, a little lower, are taken away. */
  private drawEdge(
    { canvas, paint }: Layer,
    people: HTMLCanvasElement,
    { color, rim, strength }: Lamp,
    ratio: number,
    height: number,
  ): void {
    const { width } = canvas;
    paint.globalCompositeOperation = "copy";
    paint.drawImage(people, 0, 0);
    paint.globalCompositeOperation = "source-in";
    const fade = paint.createLinearGradient(0, 0, 0, height);
    fade.addColorStop(0, css(mix(color, WHITE, 0.45), 0.62 * strength));
    fade.addColorStop(0.55, css(mix(color, WHITE, 0.25), 0.34 * strength));
    fade.addColorStop(1, css(color, 0.06 * strength));
    paint.fillStyle = fade;
    paint.fillRect(0, 0, width, canvas.height);
    paint.globalCompositeOperation = "destination-out";
    paint.drawImage(people, rim * ratio * 0.5, rim * ratio);
    paint.globalCompositeOperation = "source-over";
  }
}

function shadePeople(paint: Paint, width: number, height: number, { color, strength }: Lamp): void {
  paint.globalCompositeOperation = "source-atop";
  const fall = paint.createLinearGradient(0, 0, 0, height);
  fall.addColorStop(0, css(mix(color, WHITE, 0.4), 0.13 * strength));
  fall.addColorStop(0.32, css(color, 0.03 * strength));
  fall.addColorStop(0.6, css(SHADE, 0.16));
  fall.addColorStop(1, css(SHADE, 0.52));
  paint.fillStyle = fall;
  paint.fillRect(0, 0, width, height);
  paint.globalCompositeOperation = "source-over";
}

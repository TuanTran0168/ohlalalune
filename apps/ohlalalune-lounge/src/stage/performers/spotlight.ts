import { createLayer, type Layer, type Paint } from "@/stage/drawing/brush";
import { type Color, css, mix, WHITE } from "@/stage/drawing/color";
import type { Rectangle } from "@/stage/room/layout";
import type { PeopleFinish } from "@/stage/themes/theme";

/** A canvas grows in steps, so that somebody who walks closer does not need a new one in every frame. */
const GROWS_BY = 96;
const SHADE: Color = [14, 5, 16];

export interface Lamp {
  color: Color;
  /** From 0, in the dark, to 1. */
  strength: number;
  /** Width of the bright edge, in pixels. */
  rim: number;
  /** Where the floor is that shines, in pixels from the top of the box. Nobody else is mirrored. */
  floor: number;
}

/** What a polished floor gives back. */
const MIRRORED = 0.3;
/** One looks down on the floor, so what lies in it is shorter. */
const MIRRORED_HEIGHT = 0.7;

/**
 * People in the light of the lamps above them: bright on the head and the
 * shoulders, darker towards the floor, with a thin bright edge where the light
 * comes from behind. It is laid over whatever they are drawn with, so a new
 * singer or instrument gets it for free.
 */
export class Spotlight {
  private people: Layer | null = null;
  private edge: Layer | null = null;

  get isNew(): boolean {
    return this.people === null;
  }

  light(target: Paint, box: Rectangle, lamp: Lamp, finish: PeopleFinish, draw: (paint: Paint) => void): void {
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
    this.drawEdge(edge, people.canvas, lamp, finish, ratio, drawnHeight);
    shadePeople(people.paint, width, drawnHeight, lamp);
    layMaterial(people.paint, width, drawnHeight, finish);
    people.paint.globalCompositeOperation = "lighter";
    people.paint.drawImage(edge.canvas, 0, 0);
    people.paint.globalCompositeOperation = "source-over";
    const alpha = target.globalAlpha;
    target.save();
    target.translate(0, box.y + lamp.floor);
    target.scale(1, -MIRRORED_HEIGHT);
    target.globalAlpha = alpha * MIRRORED * lamp.strength;
    target.drawImage(people.canvas, box.x, -lamp.floor, width / ratio, height / ratio);
    target.restore();
    target.drawImage(people.canvas, box.x, box.y, width / ratio, height / ratio);
  }

  /** What is left of the people when the same people, a little lower, are taken away. */
  private drawEdge(
    { canvas, paint }: Layer,
    people: HTMLCanvasElement,
    { color, rim, strength }: Lamp,
    { edge }: PeopleFinish,
    ratio: number,
    height: number,
  ): void {
    const { width } = canvas;
    paint.globalCompositeOperation = "copy";
    paint.drawImage(people, 0, 0);
    paint.globalCompositeOperation = "source-in";
    const fade = paint.createLinearGradient(0, 0, 0, height);
    if (edge) {
      fade.addColorStop(0, css(edge.color, edge.strength * strength));
      fade.addColorStop(1, css(edge.color, edge.strength * strength * EDGE_AT_FEET));
    } else {
      fade.addColorStop(0, css(mix(color, WHITE, 0.45), 0.62 * strength));
      fade.addColorStop(0.55, css(mix(color, WHITE, 0.25), 0.34 * strength));
      fade.addColorStop(1, css(color, 0.06 * strength));
    }
    paint.fillStyle = fade;
    paint.fillRect(0, 0, width, canvas.height);
    paint.globalCompositeOperation = "destination-out";
    const wide = rim * ratio * (edge?.width ?? 1);
    paint.drawImage(people, wide * 0.5, wide);
    paint.globalCompositeOperation = "source-over";
  }
}

/** A line of gold is thinner towards the floor, but never ends. */
const EDGE_AT_FEET = 0.45;

function shadePeople(paint: Paint, width: number, height: number, { color, strength }: Lamp): void {
  paint.globalCompositeOperation = "source-atop";
  const fall = paint.createLinearGradient(0, 0, 0, height);
  fall.addColorStop(0, css(mix(color, WHITE, 0.4), 0.13 * strength));
  fall.addColorStop(0.32, css(color, 0.03 * strength));
  fall.addColorStop(0.6, css(SHADE, 0.1));
  fall.addColorStop(1, css(SHADE, 0.44));
  paint.fillStyle = fall;
  paint.fillRect(0, 0, width, height);
  // The strongest lamp hangs at one side, which gives a body its roundness.
  const side = paint.createLinearGradient(0, 0, width, 0);
  side.addColorStop(0.25, css(mix(color, WHITE, 0.2), 0.2 * strength));
  side.addColorStop(0.48, css(color, 0));
  side.addColorStop(0.54, css(SHADE, 0));
  side.addColorStop(0.75, css(SHADE, 0.24 * strength));
  paint.fillStyle = side;
  paint.fillRect(0, 0, width, height);
  paint.globalCompositeOperation = "source-over";
}

function layMaterial(paint: Paint, width: number, height: number, { tint }: PeopleFinish): void {
  if (!tint) return;
  paint.globalCompositeOperation = "source-atop";
  paint.fillStyle = css(tint.color, tint.strength);
  paint.fillRect(0, 0, width, height);
  paint.globalCompositeOperation = "source-over";
}

import { type Brush, createLayer, type Paint } from "@/stage/drawing/brush";
import { createRandom, type Random } from "@/stage/drawing/random";
import { doorHeight } from "@/stage/sceneries/pieces";
import { findSeason, type SeasonKey } from "@/stage/seasons";
import type { Bulb, SeasonArt, Spot } from "@/stage/seasons/season";

import type { Frame } from "./frame";
import type { Layout } from "./layout";

/** From the middle to the outer edge of the piano and of the bass, in singer sizes. */
const BAND_REACH = 1.5;
/** Lower than the musicians, in singer sizes: it frames the band, and never competes with it. */
const PROP_HEIGHT = 0.78;
/** Towards the guests, in front of where the band stands, in singer sizes. */
const PROP_FORWARD = 0.06;
const PROP_HEIGHT_AT_DOOR = 0.92;
/** The widest thing that stands on the stage, as a share of its height. */
const PROP_WIDTH = 0.88;
const DOOR_DISTANCE = 1.05;
const TWINKLE_SPEED = 1.4;
const SIDES = [
  ["left", -1],
  ["right", 1],
] as const;

/** Gives what was painted the material of the theme. */
type Finish = (canvas: HTMLCanvasElement) => void;

interface Layer {
  canvas: HTMLCanvasElement;
  bulbs: Bulb[];
}

/** Puts a season over a place, whatever that place looks like. */
export class Decorations {
  private art: SeasonArt | null = null;
  private props: Layer | null = null;
  private garland: Layer | null = null;
  private doorBulbs: Bulb[] = [];
  /** The measures it was put up for; for a moment the window may already have others. */
  private hung = { width: 1, stageY: 1 };
  private finish: Finish = () => {};

  /** Paints everything that stands still. */
  putUp(key: SeasonKey | null, layout: Layout, pixelRatio: number, seed: number, finish: Finish): void {
    this.finish = finish;
    this.art = key && findSeason(key);
    this.props = null;
    this.garland = null;
    this.hung = layout;
    const { art } = this;
    if (!art) return;
    const random = createRandom(seed);
    const { centerX, halfStage, singerSize, stageY, width } = layout;
    const paintLayer = (draw: (paint: Paint) => Bulb[]): Layer => {
      const { canvas, paint } = createLayer(width, stageY + singerSize * 0.1, pixelRatio);
      const bulbs = draw(paint);
      finish(canvas);
      return { bulbs, canvas };
    };
    const height = singerSize * PROP_HEIGHT;
    const innerEdge = singerSize * BAND_REACH;
    // On a phone the band already fills the stage.
    if (halfStage - innerEdge > (height * PROP_WIDTH) / 2) {
      // In the corners of the stage, where nobody plays.
      const distance = Math.min(halfStage, width / 2 - (height * PROP_WIDTH) / 2);
      const ground = stageY + singerSize * PROP_FORWARD;
      this.props = paintLayer((paint) => paintPair(art, paint, random, { x: centerX, ground, height }, distance));
    }
    this.garland = paintLayer((paint) => art.paintGarland(paint, layout, random));
  }

  /** One on each side of the door, on the layer of the entrance. */
  paintEntrance(target: Paint, layout: Layout, ground: number, pixelRatio: number, seed: number): void {
    if (!this.art) return;
    const door = doorHeight(layout.width, layout.height);
    const spot = { x: layout.centerX, ground, height: door * PROP_HEIGHT_AT_DOOR };
    const { canvas, paint } = createLayer(layout.width, ground, pixelRatio);
    this.doorBulbs = paintPair(this.art, paint, createRandom(seed), spot, door * DOOR_DISTANCE);
    this.finish(canvas);
    target.drawImage(canvas, 0, 0, layout.width, ground);
  }

  /** Behind the band. A screen needs the whole stage. */
  drawProps(frame: Frame, light: number): void {
    if (!frame.places.screen) draw(frame, this.props, light, this.hung);
  }

  drawGarland(frame: Frame, light: number): void {
    draw(frame, this.garland, light, this.hung);
  }

  drawAir(frame: Frame): void {
    this.art?.drawAir?.(frame);
  }

  drawDoorLights(brush: Brush, seconds: number): void {
    if (this.art) twinkle(brush, this.doorBulbs, seconds);
  }
}

type Middle = Omit<Spot, "side">;

const paintPair = (art: SeasonArt, paint: Paint, random: Random, middle: Middle, distance: number): Bulb[] =>
  SIDES.flatMap(([side, sign]) => art.paintProp(paint, { ...middle, x: middle.x + sign * distance, side }, random));

function draw(
  { brush, drift, layout }: Frame,
  layer: Layer | null,
  light: number,
  hung: { width: number; stageY: number },
): void {
  if (!layer) return;
  const { paint } = brush;
  paint.globalAlpha = light;
  paint.drawImage(layer.canvas, 0, 0, layout.width, layout.stageY + layout.singerSize * 0.1);
  paint.globalAlpha = 1;
  paint.save();
  paint.scale(layout.width / hung.width, layout.stageY / hung.stageY);
  twinkle(brush, layer.bulbs, drift);
  paint.restore();
}

/** Small lights stay on while the stage is dark, and never flash. */
function twinkle(brush: Brush, bulbs: readonly Bulb[], seconds: number): void {
  brush.addLight(() => {
    bulbs.forEach(({ color, radius, x, y }, index) => {
      const shine = 0.55 + 0.35 * Math.sin(seconds * TWINKLE_SPEED + index * 2.1);
      brush.glow(x, y, radius * 5, radius * 5, color, shine);
    });
  });
}

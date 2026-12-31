import type { Paint } from "@/stage/drawing/brush";
import type { Color } from "@/stage/drawing/color";
import type { Random } from "@/stage/drawing/random";
import type { Frame } from "@/stage/room/frame";
import type { Layout } from "@/stage/room/layout";

/** A small light on something that stands still. The room lets it twinkle. */
export interface Bulb {
  x: number;
  y: number;
  radius: number;
  color: Color;
}

/** Where something stands: beside the band, or beside the door outside. */
export interface Spot {
  x: number;
  ground: number;
  height: number;
  side: "left" | "right";
}

/**
 * How the lounge is decorated for a while. It lies over every scenery, so it
 * knows nothing about them. What stands still is painted once.
 */
export interface SeasonArt {
  paintProp(paint: Paint, spot: Spot, random: Random): Bulb[];
  /** Hangs above the stage. In the middle it must stay short, because of the screen. */
  paintGarland(paint: Paint, layout: Layout, random: Random): Bulb[];
  /** What falls through the air, only under the open sky. */
  drawAir?(frame: Frame): void;
}

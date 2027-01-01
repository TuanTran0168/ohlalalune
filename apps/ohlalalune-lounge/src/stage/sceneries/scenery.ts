import type { Scene } from "@ohlalalune/contracts";

import type { Paint } from "@/stage/drawing/brush";
import type { Color } from "@/stage/drawing/color";
import type { Random } from "@/stage/drawing/random";
import type { LineUpKey } from "@/stage/performers/band/lineUps";
import type { Frame } from "@/stage/room/frame";
import type { Layout, Rectangle } from "@/stage/room/layout";
import type { FloorColors } from "@/stage/room/stageFloor";

/** What a scenery needs to paint a layer that does not move. */
export interface Canvas {
  paint: Paint;
  layout: Layout;
  scene: Scene;
  random: Random;
}

/** The street, the river bank or the hill in front of the entrance. */
export interface Entrance {
  /** Where the ground starts, as a share of the height. */
  ground: number;
  paint(canvas: Canvas): void;
  /** How large the door is, next to a usual one. Missing where it is a usual one. */
  door?: { width: number; height: number };
  sign: { color: string; glow: string; light: string };
}

/**
 * One place where a show can happen. Layers that stand still are painted once
 * and only again when the window changes size.
 */
export interface Scenery {
  houseLight: Color;
  floor: FloorColors;
  /** The colour under the tables. */
  ground: string;
  /** What is behind the stage, painted once. */
  paintBackdrop(canvas: Canvas): void;
  /** How bright the backdrop is while the house and the stage are dark. */
  backdropGlow: number;
  /** How far the sun outshines the lamps, from 0 to 1. Missing after dark. */
  daylight?: number;
  /** Who plays here when nobody chose another band. */
  lineUp: LineUpKey;
  /** What hangs in front of the stage, painted once. */
  paintForeground?(canvas: Canvas): void;
  /** Things that move, between the backdrop and the band. */
  drawProps?(frame: Frame): void;
  /** What the screen hangs on. It must stay outside `screen`. */
  drawScreenFrame(frame: Frame, screen: Rectangle): void;
  entrance: Entrance;
}

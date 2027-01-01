import type { Scene } from "@ohlalalune/contracts";

import type { Brush, Paint } from "@/stage/drawing/brush";
import type { Color } from "@/stage/drawing/color";
import type { Random } from "@/stage/drawing/random";
import type { LineUpKey } from "@/stage/performers/band/lineUps";
import type { Frame } from "@/stage/room/frame";
import type { Layout, Rectangle } from "@/stage/room/layout";
import type { Seating } from "@/stage/room/seating";
import type { FloorColors } from "@/stage/room/stageFloor";

/** What a scenery needs to paint a layer that does not move. */
export interface Canvas {
  paint: Paint;
  layout: Layout;
  scene: Scene;
  random: Random;
}

/** What moves at the way in. `open` has no doors: the guest walks through. */
export type OpeningKey = "swing" | "slide" | "curtain" | "open";

/** The way in. All measures are heights of a usual door. */
export interface Doorway {
  width: number;
  height: number;
  /** How far above the street it starts, on top of steps. */
  lift?: number;
  isArched?: boolean;
  /** One sees the open air through its doors, and no hallway. */
  isOpenAir?: boolean;
  opens: OpeningKey;
}

/** Where that way in is in this window. */
export interface DoorPlace {
  x: number;
  top: number;
  /** Its lower edge. The street is lower still where there are steps. */
  ground: number;
  street: number;
  width: number;
  height: number;
  /** The height of a usual door, in pixels. Everything around the door is measured with it. */
  unit: number;
}

/** What moves while a guest stands outside. It is drawn in every frame, so there is little of it. */
export interface Street {
  brush: Brush;
  layout: Layout;
  door: DoorPlace;
  /** Seconds that stand still for a guest who wants no motion. */
  drift: number;
}

/** The street, the river bank or the hill in front of a place, and its way in. */
export interface Entrance {
  /** Where the ground starts, as a share of the height. */
  ground: number;
  sign: { color: string; glow: string; light: string };
  doorway: Doorway;
  paintStreet(canvas: Canvas, door: DoorPlace): void;
  /** Everything around the way in. A guest who leaves sees it once more, from inside. */
  paintGate(canvas: Canvas, door: DoorPlace): void;
  /** The closed doors. Nothing may be painted outside of the way in. */
  paintDoors?(paint: Paint, door: DoorPlace): void;
  drawLife?(street: Street): void;
}

/**
 * One place where a show can happen. Layers that stand still are painted once
 * and only again when the window changes size.
 */
export interface Scenery {
  houseLight: Color;
  /** The colour of the haze beside the stage, cooler than the light on the singer. */
  air: Color;
  floor: FloorColors;
  /** The colour under the tables. */
  ground: string;
  /** What is behind the stage, painted once. */
  paintBackdrop(canvas: Canvas): void;
  /** How bright the backdrop is while the house and the stage are dark. */
  backdropGlow: number;
  /** The wall behind the singer shines by itself, so the moon of the house is not lit on it. */
  hasShiningWall?: boolean;
  /** How far the sun outshines the lamps, from 0 to 1. Missing after dark. */
  daylight?: number;
  /** Who plays here when nobody chose another band. */
  lineUp: LineUpKey;
  /** What the guests sit on. */
  seating: Seating;
  /** What hangs in front of the stage, painted once. */
  paintForeground?(canvas: Canvas): void;
  /** Things that move, between the backdrop and the band. */
  drawProps?(frame: Frame): void;
  /** What the screen hangs on. It must stay outside `screen`. */
  drawScreenFrame(frame: Frame, screen: Rectangle): void;
  entrance: Entrance;
}

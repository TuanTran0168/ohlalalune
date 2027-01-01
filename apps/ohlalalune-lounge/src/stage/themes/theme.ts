import type { Color } from "@/stage/drawing/color";
import type { Costume } from "@/stage/performers/costumes";
import type { Frame } from "@/stage/room/frame";
import type { FloorLook } from "@/stage/room/stageFloor";
import type { Canvas } from "@/stage/sceneries/scenery";

/** Something that stands still and is painted once. */
export interface StillLayer {
  canvas: HTMLCanvasElement;
  pixelRatio: number;
  isUnderTheSky: boolean;
}

/** What people on stage are made of. It is laid over them in every frame, so there is little of it. */
export interface PeopleFinish {
  /** Lies over them, from 0 to 1. */
  tint?: { color: Color; strength: number };
  /** The bright line around them. `width` is a share of the usual one. */
  edge?: { color: Color; strength: number; width: number };
}

/**
 * The material a place is drawn with. It lies over every scenery and every
 * season, and knows none of them, so a new one is one file.
 */
export interface StageTheme {
  /** The buttons around the stage take the colour of its lamps. Other themes bring their own colours. */
  hasButtonsInLamplight: boolean;
  /** What is behind the singer, what hangs above, and what stands in front or outside. */
  finishBackdrop(layer: StillLayer): void;
  finishHanging(layer: StillLayer): void;
  finishFront(layer: StillLayer): void;
  /** What a wall of lamps looks like while they are off. */
  wallAtNight: Color;
  /** Lies over the guests while somebody sings, `strength` from 0 to 1. */
  audienceShade: { color: Color; strength: number };
  /** The moon of the house. Where it is `everywhere` it also hangs under the open sky. */
  moon: {
    isEverywhere: boolean;
    /** With all lamps on. Above 1 it hides the wall before the last lamp is on. */
    brightness: number;
    paint(canvas: Canvas): void;
  };
  drawFloor(frame: Frame, look: FloorLook): void;
  /** `lamplight` is what the sun leaves of the lamps. */
  drawLamps(frame: Frame, lamplight: number, air: Color): void;
  /** How much of the light on the singer can be seen in the air, from 0 to 1. */
  haze: number;
  /** What a coloured lamp looks like on this material. */
  toneOf(light: Color): Color;
  /** What the clothes of the singer are made of. Their cut and their colour belong to the evening. */
  dress(costume: Costume): Costume;
  singer: PeopleFinish;
  band: PeopleFinish;
}

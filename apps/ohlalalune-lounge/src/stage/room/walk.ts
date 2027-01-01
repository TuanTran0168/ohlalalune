import { clamp, FULL_TURN, smooth } from "@/stage/drawing/numbers";

import type { Layout } from "./layout";

/** Where the guest's eyes are: how far the whole picture is moved, and how near it is. */
export interface Eyes {
  x: number;
  y: number;
  zoom: number;
}

export const AT_THE_TABLE: Eyes = { x: 0, y: 0, zoom: 1 };

/** What a guest on the way out sees. */
export interface WayOut {
  room: Eyes;
  /** The wall with the door, which is to the right of the room. */
  door: Eyes;
  /** The room is behind the guest. */
  hasTurned: boolean;
  veil: number;
}

/** Who stands looks down on the tables, and is a little nearer to the stage. */
const STANDING_ZOOM = 0.1;
const STANDING_DROP = 0.06;
/** They stand up, turn and walk, and each begins before the one before it is over. All are shares of the way. */
const STANDS_BY = 0.3;
const TURNS = { from: 0.14, for: 0.46 };
const WALKS_FROM = 0.5;
const DARK_FROM = 0.7;
/** At this zoom the door is larger than the window. */
const DOOR_ZOOM = 4.2;
/** Eyes are a little above the handle of the door. */
export const EYE_LEVEL = 0.52;
const STRIDES = 3;
const STRIDE_HEIGHT = 0.012;
const SITS_DOWN_WITHIN_SECONDS = 1.3;

function standing(share: number, { height }: Layout, edge: number): Eyes {
  const zoom = 1 + STANDING_ZOOM * share;
  return { x: edge * (1 - zoom), y: height * (1 - zoom + STANDING_DROP * share), zoom };
}

/** How much higher the head is between two steps, as a share of the height. */
export const strideAt = (walked: number): number =>
  STRIDE_HEIGHT * Math.abs(Math.sin((clamp(walked, 0, 1) * FULL_TURN * STRIDES) / 2));

/** `progress` goes from the table (0) through the door (1). */
export function wayOut(progress: number, layout: Layout): WayOut {
  const { centerX, height, width } = layout;
  const turned = smooth((progress - TURNS.from) / TURNS.for);
  const walked = clamp((progress - WALKS_FROM) / (1 - WALKS_FROM), 0, 1);
  const zoom = 1 + (DOOR_ZOOM - 1) * walked ** 2;
  const door = {
    x: width * (1 - turned) + centerX * (1 - zoom),
    // Near the edge of the picture a step would show what is not painted.
    y: height * (EYE_LEVEL * (1 - zoom) + Math.min(strideAt(walked), (zoom - 1) * EYE_LEVEL)),
    zoom,
  };
  const room = standing(smooth(progress / STANDS_BY), layout, width);
  // The wall goes on where the room ends, whatever the eyes do.
  room.x = door.x - width * room.zoom;
  return { room, door, hasTurned: turned === 1, veil: clamp((walked - DARK_FROM) / (1 - DARK_FROM), 0, 1) };
}

/** Somebody who has just come in is still standing. */
export const sittingDown = (secondsSinceArrival: number, layout: Layout): Eyes => {
  const share = 1 - smooth(secondsSinceArrival / SITS_DOWN_WITHIN_SECONDS);
  return share > 0 ? standing(share, layout, layout.centerX) : AT_THE_TABLE;
};

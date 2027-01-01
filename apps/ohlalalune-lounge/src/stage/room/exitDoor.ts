import { type Paint } from "@/stage/drawing/brush";
import { type Color, css, mix, WHITE } from "@/stage/drawing/color";
import { smooth } from "@/stage/drawing/numbers";
import type { Canvas, Scenery } from "@/stage/sceneries/scenery";
import { DOOR_SHAPE, doorHeight, fillRectangle, halo } from "@/stage/sceneries/pieces";

import type { Layout } from "./layout";
import { EYE_LEVEL } from "./walk";

/** All measures are shares: of the window, or of the door. */
const GROUND = 0.8;
const DOOR_HEIGHT = 0.52;
const DOOR_WIDTH = 0.6;
/** A narrow window leaves room for the open leaves. */
const WIDEST_DOOR = 0.42;
const LEAF_REACH = 0.34;
const LEAF_RISE = 0.05;
/** The far end of the hallway, next to the door itself. */
const FAR_END = 0.34;
const FRAME = 0.035;
const WALL_SHADE = 0.5;
const PANELS = [
  [0.08, 0.4],
  [0.48, 0.92],
] as const;

type Corner = readonly [x: number, y: number];

function fillShape(paint: Paint, fill: string | CanvasGradient, corners: readonly Corner[]): void {
  paint.fillStyle = fill;
  paint.beginPath();
  for (const [x, y] of corners) paint.lineTo(x, y);
  paint.closePath();
  paint.fill();
}

/** The wall behind the guests, with its door open to the hallway. It looks like the rest of the place. */
export function paintExitDoor(canvas: Canvas, scenery: Scenery): void {
  const { layout, paint } = canvas;
  const { centerX, height, stageY, width } = layout;
  const ground = height * GROUND;
  const doorWidth = Math.min(height * DOOR_HEIGHT * DOOR_WIDTH, width * WIDEST_DOOR);
  const tall = doorWidth / DOOR_WIDTH;
  const top = ground - tall;
  const { floor, houseLight: light } = scenery;

  paint.save();
  paint.scale(1, ground / stageY);
  scenery.paintBackdrop(canvas);
  paint.restore();
  paint.fillStyle = css([8, 3, 6], WALL_SHADE);
  paint.fillRect(0, 0, width, ground + 4);
  fillRectangle(paint, 0, ground, width, height - ground, [css(floor.back), css(floor.front)]);
  halo(paint, centerX, ground - tall * 0.5, tall * 1.5, light, 0.55);

  // The light of the hallway falls into the room.
  const spill = paint.createLinearGradient(0, ground, 0, height);
  spill.addColorStop(0, css(light, 0.5));
  spill.addColorStop(1, css(light, 0.04));
  fillShape(paint, spill, [
    [centerX - doorWidth / 2, ground],
    [centerX + doorWidth / 2, ground],
    [centerX + doorWidth * 1.15, height],
    [centerX - doorWidth * 1.15, height],
  ]);

  const frame = tall * FRAME;
  fillRectangle(paint, centerX - doorWidth / 2 - frame, top - frame, doorWidth + frame * 2, tall + frame, [
    css(mix(floor.front, light, 0.34)),
    css(mix(floor.front, light, 0.14)),
  ]);
  paintHallway(paint, { x: centerX, top, width: doorWidth, height: tall, eye: height * EYE_LEVEL }, light);
  for (const side of [-1, 1])
    paintOpenLeaf(paint, { x: centerX + (side * doorWidth) / 2, top, side, width: doorWidth, height: tall }, scenery);
}

interface Opening {
  x: number;
  top: number;
  width: number;
  height: number;
  eye: number;
}

function paintHallway(paint: Paint, { eye, height, top, width, x }: Opening, light: Color): void {
  const towards = (from: number, to: number) => to + (from - to) * FAR_END;
  const [left, right, bottom] = [x - width / 2, x + width / 2, top + height];
  const [farLeft, farRight] = [towards(left, x), towards(right, x)];
  const [farTop, farBottom] = [towards(top, eye), towards(bottom, eye)];
  const shade = (amount: number) => css(mix([24, 10, 12], light, amount));
  fillShape(paint, shade(0.3), [
    [left, top],
    [right, top],
    [farRight, farTop],
    [farLeft, farTop],
  ]);
  fillShape(paint, shade(0.46), [
    [left, bottom],
    [right, bottom],
    [farRight, farBottom],
    [farLeft, farBottom],
  ]);
  for (const [near, far] of [
    [left, farLeft],
    [right, farRight],
  ] as const) {
    const wall = paint.createLinearGradient(near, 0, far, 0);
    wall.addColorStop(0, shade(0.36));
    wall.addColorStop(1, shade(0.74));
    fillShape(paint, wall, [
      [near, top],
      [far, farTop],
      [far, farBottom],
      [near, bottom],
    ]);
    const lamp = near + (far - near) * 0.5;
    halo(paint, lamp, top + (eye - top) * 0.72, width * 0.16, mix(light, WHITE, 0.4), 0.9);
  }
  fillRectangle(paint, farLeft, farTop, farRight - farLeft, farBottom - farTop, [css(mix(light, WHITE, 0.55)), css(light)]);
}

/** A leaf that was pushed towards the guest. */
function paintOpenLeaf(
  paint: Paint,
  { height, side, top, width, x }: { x: number; top: number; side: number; width: number; height: number },
  { floor, houseLight }: Scenery,
): void {
  const reach = side * width * LEAF_REACH;
  const rise = height * LEAF_RISE;
  // A point of the leaf: from the hinge to the handle, and from the top to the bottom.
  const at = (across: number, down: number): Corner => [
    x + reach * across,
    top - rise * across + (height + rise * 2 * across) * down,
  ];
  const wood = paint.createLinearGradient(x, 0, x + reach, 0);
  wood.addColorStop(0, css(mix(floor.front, houseLight, 0.26)));
  wood.addColorStop(1, css(mix(floor.front, houseLight, 0.08)));
  fillShape(paint, wood, [at(0, 0), at(1, 0), at(1, 1), at(0, 1)]);
  const panel = css(mix(floor.back, houseLight, 0.05), 0.75);
  for (const [from, to] of PANELS) fillShape(paint, panel, [at(0.18, from), at(0.82, from), at(0.82, to), at(0.18, to)]);
  const [handleX, handleY] = at(0.9, 0.52);
  paint.fillStyle = "#e9b36c";
  paint.fillRect(handleX - 2, handleY - height * 0.035, 4, height * 0.07);
}

/** The doors of the place open while the guest walks towards them. Shares of that way. */
const OPENS = { from: 0.12, for: 0.5 };
/** An open leaf is seen from its edge, and is still a little wide. */
const OPEN_LEAF = 0.16;

/**
 * Opens the doors that are painted on the front of a place: the two leaves are
 * taken from that picture, so it does not matter what they look like.
 */
export function drawOpening(
  paint: Paint,
  layout: Layout,
  front: HTMLCanvasElement,
  { entrance, houseLight }: Scenery,
  walked: number,
): void {
  const opened = smooth((walked - OPENS.from) / OPENS.for);
  if (opened === 0) return;
  const shape = entrance.door ?? DOOR_SHAPE;
  const ground = layout.height * entrance.ground;
  const height = doorHeight(layout.width, layout.height) * shape.height;
  const width = doorHeight(layout.width, layout.height) * shape.width;
  const top = ground - height;
  const ratio = front.width / layout.width;
  const box = { x: layout.centerX, top, width, height, eye: ground - height * EYE_LEVEL };
  paintHallway(paint, box, houseLight);
  const leaf = width / 2;
  const seen = leaf * (1 - (1 - OPEN_LEAF) * opened);
  for (const [from, to] of [
    [layout.centerX - leaf, layout.centerX - leaf],
    [layout.centerX, layout.centerX + leaf - seen],
  ] as const)
    paint.drawImage(front, from * ratio, top * ratio, leaf * ratio, height * ratio, to, top, seen, height);
}

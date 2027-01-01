import { Brush, createLayer, type Paint } from "@/stage/drawing/brush";
import { type Color, css, mix, WHITE } from "@/stage/drawing/color";
import { smooth } from "@/stage/drawing/numbers";
import { outlineDoor } from "@/stage/sceneries/entrances/parts";
import { doorHeight, fillRectangle, halo } from "@/stage/sceneries/pieces";
import type { Canvas, Doorway, DoorPlace, OpeningKey, Scenery } from "@/stage/sceneries/scenery";

import type { Layout } from "./layout";

/** All measures are shares: of the window, of the door, or of the way to it. */
const EXIT = { ground: 0.8, height: 0.56, widest: 0.5 };
const WALL_SHADE = 0.5;
/** The far end of the hallway, next to the door itself. */
const FAR_END = 0.34;
/** The doors open while the guest walks towards them. */
const OPENS = { from: 0.12, for: 0.5 };
/** An open leaf is seen from its edge, and is still a little wide. */
const OPEN_LEAF = 0.14;
/** How much larger the free edge of a leaf gets that swings all the way towards the guest. */
const PERSPECTIVE = 0.12;
const LEAF_SLICES = 24;
/** Through a door one looks at the far end of the hallway at this height. */
const EYE_IN_DOOR = 0.42;
const CURTAIN_SLICES = 48;
/** A curtain is tied back at this height, and hangs fuller above and below. */
const TIED_AT = 0.62;
const TIED_WIDTH = 0.1;

type Corner = readonly [x: number, y: number];

function placeDoor({ height, lift = 0, width }: Doorway, x: number, street: number, unit: number): DoorPlace {
  const ground = street - lift * unit;
  return { x, top: ground - height * unit, ground, street, width: width * unit, height: height * unit, unit };
}

export const entranceDoor = ({ entrance }: Scenery, { centerX, height, width }: Layout): DoorPlace =>
  placeDoor(entrance.doorway, centerX, height * entrance.ground, doorHeight(width, height));

function exitDoor({ entrance: { doorway } }: Scenery, { centerX, height, width }: Layout): DoorPlace {
  const unit = Math.min((height * EXIT.height) / doorway.height, (width * EXIT.widest) / doorway.width);
  return placeDoor(doorway, centerX, height * EXIT.ground, unit);
}

/** The front of a place, and its doors on a layer of their own, so that they can open. */
export class FrontDoor {
  private place: DoorPlace | null = null;
  private behind: HTMLCanvasElement | null = null;
  private leaves: HTMLCanvasElement | null = null;

  constructor(
    private readonly scenery: Scenery,
    /** Gives what was painted the material of the theme. */
    private readonly finish: (canvas: HTMLCanvasElement) => void = () => {},
  ) {}

  /** Paints everything that stands still, with closed doors. */
  paint(canvas: Canvas, pixelRatio: number): void {
    const { layout, paint } = canvas;
    const { entrance, houseLight } = this.scenery;
    const place = entranceDoor(this.scenery, layout);
    this.place = place;
    entrance.paintStreet(canvas, place);
    entrance.paintGate(canvas, place);
    const isOpen = entrance.doorway.opens === "open";
    if (!isOpen && !entrance.doorway.isOpenAir)
      paintInside(paint, place, entrance.doorway, () => paintHallway(paint, place, houseLight));
    this.finish(paint.canvas);
    if (isOpen) return;
    const { height, top, width, x } = place;
    const left = x - width / 2;
    const leaves = closeDoors(this.scenery, place, pixelRatio);
    const behind = createLayer(width, height, pixelRatio);
    const source = paint.canvas;
    behind.paint.drawImage(
      source,
      left * pixelRatio,
      top * pixelRatio,
      width * pixelRatio,
      height * pixelRatio,
      0,
      0,
      width,
      height,
    );
    if (!leaves) return;
    this.finish(leaves);
    paint.drawImage(leaves, left, top, width, height);
    this.behind = behind.canvas;
    this.leaves = leaves;
  }

  /** `walked` goes from standing outside (0) to walking through (1). */
  drawOpening(paint: Paint, walked: number): void {
    const { behind, leaves, place } = this;
    const opened = smooth((walked - OPENS.from) / OPENS.for);
    if (opened === 0 || !behind || !leaves || !place) return;
    paint.drawImage(behind, place.x - place.width / 2, place.top, place.width, place.height);
    WAYS_TO_OPEN[this.scenery.entrance.doorway.opens](paint, { leaves, place, opened, towards: -1 });
  }
}

function closeDoors(
  { entrance: { doorway, paintDoors } }: Scenery,
  place: DoorPlace,
  pixelRatio: number,
): HTMLCanvasElement | null {
  if (!paintDoors) return null;
  const { canvas, paint } = createLayer(place.width, place.height, pixelRatio);
  paint.translate(place.width / 2 - place.x, -place.top);
  paintInside(paint, place, doorway, () => paintDoors(paint, place));
  return canvas;
}

function paintInside(paint: Paint, place: DoorPlace, { isArched }: Doorway, draw: () => void): void {
  paint.save();
  outlineDoor(paint, place, isArched);
  paint.clip();
  draw();
  paint.restore();
}

interface Leaves {
  leaves: HTMLCanvasElement;
  place: DoorPlace;
  /** From 0 to 1. */
  opened: number;
  /** 1 for doors that open towards the guest, -1 for doors that open away from them. */
  towards: 1 | -1;
}

/** How the two halves move out of the way. They are only pictures, so it does not matter what they look like. */
const WAYS_TO_OPEN: Record<OpeningKey, (paint: Paint, leaves: Leaves) => void> = {
  swing(paint, { leaves, opened, place: { height, top, width, x }, towards }) {
    const leaf = width / 2;
    const isTowards = towards > 0;
    // Pulled all the way it lies on the wall beside the door.
    const seen = leaf * (isTowards ? 1 - 1.45 * opened : 1 - (1 - OPEN_LEAF) * opened);
    const grows = PERSPECTIVE * opened * towards;
    for (const side of [-1, 1]) {
      const hinge = x + side * leaf;
      for (let slice = 0; slice < LEAF_SLICES; slice += 1) {
        const [from, to] = [slice / LEAF_SLICES, (slice + 1) / LEAF_SLICES];
        const [edge, next] = [hinge - side * seen * from, hinge - side * seen * to];
        const tall = height * (1 + grows * from);
        const source = (side < 0 ? from : 2 - to) * (leaves.width / 2);
        paint.drawImage(
          leaves,
          source,
          0,
          leaves.width / 2 / LEAF_SLICES,
          leaves.height,
          Math.min(edge, next) - 0.3,
          top + (height - tall) * 0.45,
          Math.abs(next - edge) + 0.6,
          tall,
        );
      }
    }
  },
  slide(paint, { leaves, opened, place: { height, top, width, x } }) {
    const leaf = width / 2;
    const shown = 1 - opened;
    if (shown <= 0) return;
    // Each leaf disappears into the wall, its outer edge first.
    for (const side of [-1, 1]) {
      const source = side < 0 ? (leaves.width / 2) * opened : leaves.width / 2;
      const left = side < 0 ? x - leaf : x + leaf * opened;
      paint.drawImage(leaves, source, 0, (leaves.width / 2) * shown, leaves.height, left, top, leaf * shown, height);
    }
  },
  curtain(paint, { leaves, opened, place: { height, top, width, x } }) {
    const leaf = width / 2;
    for (let slice = 0; slice < CURTAIN_SLICES; slice += 1) {
      const share = slice / CURTAIN_SLICES;
      const fullness = share < TIED_AT ? (1 - share / TIED_AT) ** 2 * 0.62 : ((share - TIED_AT) / (1 - TIED_AT)) * 0.14;
      const seen = leaf * (1 - opened * (1 - TIED_WIDTH - fullness));
      const [sourceY, sourceHeight] = [share * leaves.height, leaves.height / CURTAIN_SLICES];
      // Whole pixels: thin cloth would show a line where two slices overlap.
      const y = Math.round(top + share * height);
      const tall = Math.round(top + (share + 1 / CURTAIN_SLICES) * height) - y;
      paint.drawImage(leaves, 0, sourceY, leaves.width / 2, sourceHeight, x - leaf, y, seen, tall);
      paint.drawImage(leaves, leaves.width / 2, sourceY, leaves.width / 2, sourceHeight, x + leaf - seen, y, seen, tall);
    }
  },
  open() {},
};

/** The front of a place at one moment, for a picture that does not move. */
export function paintFront(canvas: Canvas, scenery: Scenery, pixelRatio: number): void {
  new FrontDoor(scenery).paint(canvas, pixelRatio);
  const { layout, paint } = canvas;
  scenery.entrance.drawLife?.({ brush: new Brush(paint), layout, door: entranceDoor(scenery, layout), drift: 0 });
}

/** The wall behind the guests, with the way out in it. It looks like the rest of the place. */
export function paintExit(canvas: Canvas, scenery: Scenery, pixelRatio: number): void {
  const { layout, paint } = canvas;
  const { height, stageY, width } = layout;
  const { entrance, floor, houseLight: light } = scenery;
  const { doorway } = entrance;
  const place = exitDoor(scenery, layout);
  const { street, x } = place;

  paint.save();
  paint.scale(1, street / stageY);
  scenery.paintBackdrop(canvas);
  paint.restore();
  paint.fillStyle = css([8, 3, 6], WALL_SHADE);
  paint.fillRect(0, 0, width, street + 4);
  fillRectangle(paint, 0, street, width, height - street, [css(floor.back), css(floor.front)]);
  halo(paint, x, street - place.height * 0.5, place.height * 1.4, light, 0.5);

  // The light from outside falls into the room.
  const spill = paint.createLinearGradient(0, street, 0, height);
  spill.addColorStop(0, css(light, 0.5));
  spill.addColorStop(1, css(light, 0.04));
  fillShape(paint, spill, [
    [x - place.width / 2, street],
    [x + place.width / 2, street],
    [x + place.width * 1.15, height],
    [x - place.width * 1.15, height],
  ]);

  const leadsOutside = doorway.opens === "open" || doorway.isOpenAir;
  if (doorway.opens === "open") paintGlimpse(paint, place, scenery, pixelRatio);
  else if (leadsOutside) paintInside(paint, place, doorway, () => paintOutside(paint, place, scenery));
  entrance.paintGate(canvas, place);
  if (!leadsOutside) paintInside(paint, place, doorway, () => paintHallway(paint, place, light));
  const leaves = closeDoors(scenery, place, pixelRatio);
  if (leaves) WAYS_TO_OPEN[doorway.opens](paint, { leaves, place, opened: 1, towards: 1 });
}

/** A gate without doors has no edges of its own, so what is behind it fades into the place. */
function paintGlimpse(paint: Paint, place: DoorPlace, scenery: Scenery, pixelRatio: number): void {
  const { height, top, width, x } = place;
  const { canvas, paint: glimpse } = createLayer(width, height, pixelRatio);
  glimpse.translate(width / 2 - x, -top);
  paintOutside(glimpse, place, scenery);
  glimpse.setTransform(canvas.width, 0, 0, canvas.height * 1.5, canvas.width / 2, canvas.height * 0.86);
  const fade = glimpse.createRadialGradient(0, 0, 0.2, 0, 0, 0.5);
  fade.addColorStop(0, "#000");
  fade.addColorStop(1, "#0000");
  glimpse.globalCompositeOperation = "destination-in";
  glimpse.fillStyle = fade;
  glimpse.fillRect(-1, -1, 2, 2);
  paint.drawImage(canvas, x - width / 2, top, width, height);
}

/** Through the gate one sees the evening, or the day, and the lamps along the way home. */
function paintOutside(
  paint: Paint,
  { ground, height, top, width, x }: DoorPlace,
  { daylight = 0, houseLight: light }: Scenery,
): void {
  const horizon = top + height * 0.62;
  const shade = (night: Color, day: Color) => css(mix(night, day, daylight));
  fillRectangle(paint, x - width / 2, top, width, horizon - top, [
    shade([14, 20, 48], [96, 156, 204]),
    shade([58, 53, 96], [214, 226, 222]),
  ]);
  fillRectangle(paint, x - width / 2, horizon, width, ground - horizon, [
    shade([28, 26, 44], [126, 168, 118]),
    shade([14, 12, 22], [78, 118, 74]),
  ]);
  halo(paint, x, horizon, width * 0.5, light, 0.6);
  const path = paint.createLinearGradient(0, horizon, 0, ground);
  path.addColorStop(0, css(light, 0.75));
  path.addColorStop(1, css(mix(light, [60, 40, 40], 0.5), 0.9));
  fillShape(paint, path, [
    [x - width * 0.04, horizon],
    [x + width * 0.04, horizon],
    [x + width * 0.34, ground],
    [x - width * 0.34, ground],
  ]);
  for (const share of [0.12, 0.34, 0.7])
    for (const side of [-1, 1]) {
      const [lampX, lampY] = [x + side * width * (0.07 + share * 0.34), horizon + (ground - horizon) * share];
      halo(paint, lampX, lampY - width * 0.1 * (0.4 + share), width * (0.05 + share * 0.14), mix(light, WHITE, 0.4), 0.95);
    }
}

function fillShape(paint: Paint, fill: string | CanvasGradient, corners: readonly Corner[]): void {
  paint.fillStyle = fill;
  paint.beginPath();
  for (const [x, y] of corners) paint.lineTo(x, y);
  paint.closePath();
  paint.fill();
}

function paintHallway(paint: Paint, { height, top, width, x }: DoorPlace, light: Color): void {
  const eye = top + height * EYE_IN_DOOR;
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

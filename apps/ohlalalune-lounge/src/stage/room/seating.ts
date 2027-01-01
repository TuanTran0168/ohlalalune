import type { Paint } from "@/stage/drawing/brush";
import { type Color, css, mix } from "@/stage/drawing/color";

/** What the guests of a place sit on. */
export interface Seating {
  chair: ChairKey;
  color: Color;
  /** Small round tables with a candle. Without them people sit in rows. */
  hasTables: boolean;
  /** How far the ends of a row reach towards the stage, as a share of the height. */
  curve?: number;
}

interface Chair {
  /** How many people sit on one. */
  seats: number;
  /** Filled with the colour of the place, seen from behind. One unit is half a head. */
  back: string;
  /** Lines on top, lighter than the back. */
  trim?: string;
  trimWidth?: number;
}

/** A new kind of chair is one entry here. */
const CHAIRS = {
  /** Deep, round and soft, for an evening that lasts. */
  armchair: {
    seats: 1,
    back: "M-2.5 6V2.9C-2.5 1.5-1.6.95 0 .95S2.5 1.5 2.5 2.9V6Z",
    trim: "M-2.3 2.9C-2.3 1.7-1.5 1.15 0 1.15S2.3 1.7 2.3 2.9M-.8 1.3V4M.8 1.3V4",
    trimWidth: 0.1,
  },
  /** The chair of every old café: two bent rods of beech. */
  bentwood: {
    seats: 1,
    back: "",
    trim: "M-1.7 6V2.6C-1.7 1.4-1 .95 0 .95S1.7 1.4 1.7 2.6V6M-.95 6V3C-.95 2.1-.6 1.75 0 1.75S.95 2.1.95 3V6",
    trimWidth: 0.26,
  },
  /** Rows of folding seats, as in an opera house. */
  theatre: {
    seats: 1,
    back: "M-2.45 6V1.9C-2.45 1.3-1.4 1.05 0 1.05S2.45 1.3 2.45 1.9V6Z",
    trim: "M-2.45 2C-2.45 1.3-1.4 1.05 0 1.05S2.45 1.3 2.45 2M0 2V3.4",
    trimWidth: 0.16,
  },
  /** High, with just enough back to lean on. */
  stool: { seats: 1, back: "M-1.7 1.9H1.7V3.1H-1.7ZM-1.3 3.1H-.95V6H-1.3ZM.95 3.1H1.3V6H.95Z" },
  rattan: {
    seats: 1,
    back: "M-2.2 6V2.7C-2.2 1.5-1.4 1 0 1S2.2 1.5 2.2 2.7V6Z",
    trim: "M-2 2.4 .6 5M-1.3 1.6 2 4.9M-.2 1.3 2.1 3.5M2 2.4-.6 5M1.3 1.6-2 4.9M.2 1.3-2.1 3.5",
    trimWidth: 0.09,
  },
  /** Light enough to carry onto a lawn for a wedding. */
  crossback: {
    seats: 1,
    back: "",
    trim: "M-1.6 6V1.9C-1.6 1.2-.9 1 0 1S1.6 1.2 1.6 1.9V6M-1.6 1.9 1.6 4.2M1.6 1.9-1.6 4.2",
    trimWidth: 0.24,
  },
  /** Two planks for two people. */
  bench: {
    seats: 2,
    back: "M-5 1.7H5V2.45H-5ZM-5 2.75H5V3.5H-5ZM-4.3 1.5H-3.9V6H-4.3ZM3.9 1.5H4.3V6H3.9Z",
    trim: "M-5 1.75H5M-5 2.8H5",
    trimWidth: 0.1,
  },
  /** Canvas between two slats, for the sand. */
  deck: {
    seats: 1,
    back: "M-1.9 1.2H1.9V6H-1.9Z",
    trim: "M-1.15 1.2V6M0 1.2V6M1.15 1.2V6M-2.1 1.15H2.1",
    trimWidth: 0.3,
  },
} satisfies Record<string, Chair>;

export type ChairKey = keyof typeof CHAIRS;

export const seatsOn = (chair: ChairKey): number => CHAIRS[chair].seats;

const NIGHT: Color = [14, 8, 12];
const TRIM_LIGHT: Color = [255, 236, 206];

interface Outline {
  back: Path2D;
  trim: Path2D | null;
  trimWidth: number;
}

const outlines = new Map<ChairKey, Outline>();

function outlineOf(key: ChairKey): Outline {
  const known = outlines.get(key);
  if (known) return known;
  const chair: Chair = CHAIRS[key];
  const outline = {
    back: new Path2D(chair.back),
    trim: chair.trim ? new Path2D(chair.trim) : null,
    trimWidth: chair.trimWidth ?? 0,
  };
  outlines.set(key, outline);
  return outline;
}

/** Draws one row of chairs in front of the people who sit on them. `light` goes from 0 to 1. */
export function drawChairs(
  paint: Paint,
  { chair, color }: Seating,
  places: readonly { x: number; y: number }[],
  size: number,
  light: number,
): void {
  const { back, trim, trimWidth } = outlineOf(chair);
  paint.fillStyle = css(mix(NIGHT, color, light));
  paint.strokeStyle = css(mix(NIGHT, mix(color, TRIM_LIGHT, 0.3), light));
  paint.lineWidth = trimWidth;
  paint.lineCap = "round";
  for (const { x, y } of places) {
    paint.save();
    paint.translate(x, y);
    paint.scale(size, size);
    paint.fill(back);
    if (trim) paint.stroke(trim);
    paint.restore();
  }
}

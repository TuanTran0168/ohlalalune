import type { Scene } from "@ohlalalune/contracts";

import { clamp } from "@/stage/drawing/numbers";
import type { Frame } from "@/stage/room/frame";

import { drawBassist } from "./bassist";
import { drawCajonist } from "./cajonist";
import { drawDrummer } from "./drummer";
import { drawGuitarist } from "./guitarist";
import { drawKeyboardist } from "./keyboardist";
import { type DrawMusician, playingOf } from "./musician";
import { drawPianist } from "./pianist";
import { drawSaxophonist } from "./saxophonist";

/** Where one musician stands, from the middle of the stage. */
interface Stand {
  draw: DrawMusician;
  /** The largest share of half the stage, and the largest number of singer sizes. */
  share: number;
  distance: number;
  /** How far behind the front of the stage, in singer sizes. People further back are smaller. */
  depth: number;
  scale: number;
  /** Leaves the stage where half of it is narrower than this many singer sizes. */
  needs?: number;
}

/** Adding a band to the contracts without placing it does not compile. */
export type LineUpKey = NonNullable<Scene["bandKey"]>;

/** Whoever stands behind comes first. */
const LINE_UPS = {
  /** A grand piano, a guitar and a double bass: the classic lounge. */
  lounge: [
    { draw: drawPianist, share: -0.62, distance: 1.08, depth: 0.035, scale: 1 },
    { draw: drawBassist, share: 0.72, distance: 1.2, depth: 0.05, scale: 1 },
    { draw: drawGuitarist, share: 0.38, distance: 0.62, depth: 0.03, scale: 0.96 },
  ],
  /** What fits in the back of a car: for terraces and gardens. */
  acoustic: [
    { draw: drawKeyboardist, share: -0.5, distance: 0.76, depth: 0.06, scale: 0.94 },
    { draw: drawCajonist, share: 0.8, distance: 1.18, depth: 0.05, scale: 0.98 },
    { draw: drawGuitarist, share: 0.4, distance: 0.6, depth: 0.03, scale: 0.98 },
  ],
  /** Drums on a riser and a saxophone, for the bigger stages. */
  full: [
    { draw: drawDrummer, share: 0.5, distance: 0.72, depth: 0.1, scale: 0.88 },
    { draw: drawPianist, share: -0.66, distance: 1.2, depth: 0.04, scale: 1 },
    { draw: drawBassist, share: 0.85, distance: 1.42, depth: 0.05, scale: 0.98, needs: 1.5 },
    { draw: drawSaxophonist, share: -0.3, distance: 0.44, depth: 0.05, scale: 0.96, needs: 1.5 },
    { draw: drawGuitarist, share: 1.1, distance: 1.85, depth: 0.02, scale: 0.94, needs: 2.1 },
  ],
  /** Nobody but a grand piano, close to the singer. */
  piano_solo: [{ draw: drawPianist, share: -0.5, distance: 0.8, depth: 0.03, scale: 1.04 }],
  jazz_trio: [
    { draw: drawDrummer, share: 0.46, distance: 0.66, depth: 0.09, scale: 0.88 },
    { draw: drawPianist, share: -0.62, distance: 1.06, depth: 0.035, scale: 1 },
    { draw: drawBassist, share: 0.88, distance: 1.36, depth: 0.04, scale: 1 },
  ],
  guitar_duo: [
    { draw: drawCajonist, share: -0.5, distance: 0.7, depth: 0.04, scale: 1 },
    { draw: drawGuitarist, share: 0.46, distance: 0.66, depth: 0.03, scale: 1 },
  ],
} satisfies Record<LineUpKey, readonly Stand[]>;

/** A stage narrower than this many singer sizes, from the middle to its edge, is a tight fit. */
const COMFORTABLE = 1.2;
const SMALLEST = 0.74;

/** The house band, behind the singer. */
export function drawBand(frame: Frame, singerSize: number, lineUp: LineUpKey): void {
  const { layout, mood } = frame;
  if (mood.band <= 0.01) return;
  const { centerX, halfStage, stageY } = layout;
  const size = singerSize * clamp(halfStage / (singerSize * COMFORTABLE), SMALLEST, 1);
  const playing = playingOf(frame);
  const { paint } = playing;
  paint.save();
  paint.globalAlpha = mood.band;
  const stands: readonly Stand[] = LINE_UPS[lineUp];
  for (const { depth, distance, draw, needs = 0, scale, share } of stands) {
    if (halfStage < singerSize * needs) continue;
    paint.save();
    const x = Math.sign(share) * Math.min(halfStage * Math.abs(share), size * distance);
    paint.translate(centerX + x, stageY - size * depth);
    paint.scale(size * scale, size * scale);
    draw(playing);
    paint.restore();
  }
  paint.restore();
}

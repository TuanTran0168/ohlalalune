import type { Scene } from "@ohlalalune/contracts";

import { approach, clamp, FULL_TURN } from "@/stage/drawing/numbers";
import { Spotlight } from "@/stage/performers/spotlight";
import type { Frame } from "@/stage/room/frame";
import { SWAY_BEATS } from "@/stage/room/mood";

import { drawBassist } from "./bassist";
import { drawCajonist } from "./cajonist";
import { drawDrummer } from "./drummer";
import { drawElectricBassist } from "./electricBassist";
import { drawElectricGuitarist } from "./electricGuitarist";
import { drawGuitarist } from "./guitarist";
import { drawKeyboardist } from "./keyboardist";
import { drawPianist } from "./pianist";
import { type DrawMusician, playingOf } from "./playing";
import { drawSaxophonist } from "./saxophonist";
import { drawTrumpeter } from "./trumpeter";
import { drawViolinist } from "./violinist";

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
  /** A grand piano, drums on a riser and a saxophone, for the bigger stages. */
  full: [
    { draw: drawDrummer, share: 0.5, distance: 0.74, depth: 0.1, scale: 0.88 },
    { draw: drawPianist, share: -0.66, distance: 1.22, depth: 0.04, scale: 1 },
    { draw: drawBassist, share: 0.94, distance: 1.45, depth: 0.05, scale: 0.98, needs: 1.5 },
    { draw: drawSaxophonist, share: -0.36, distance: 0.52, depth: 0.03, scale: 0.96, needs: 1.5 },
    { draw: drawElectricGuitarist, share: 1.1, distance: 1.95, depth: 0.03, scale: 0.94, needs: 2.1 },
  ],
  /** What plays at most evenings today: everything with a cable. */
  modern: [
    { draw: drawDrummer, share: 0.5, distance: 0.72, depth: 0.1, scale: 0.88 },
    { draw: drawKeyboardist, share: -0.5, distance: 0.72, depth: 0.06, scale: 0.96 },
    { draw: drawElectricGuitarist, share: 0.88, distance: 1.34, depth: 0.03, scale: 0.97, needs: 1.25 },
    { draw: drawSaxophonist, share: -0.88, distance: 1.24, depth: 0.03, scale: 0.97, needs: 1.25 },
    { draw: drawElectricBassist, share: -1.1, distance: 1.72, depth: 0.05, scale: 0.97, needs: 2 },
  ],
  /** Horns in front of a rhythm section: for swing and for cellars. */
  brass: [
    { draw: drawDrummer, share: 0.5, distance: 0.72, depth: 0.1, scale: 0.88 },
    { draw: drawPianist, share: -0.66, distance: 1.24, depth: 0.04, scale: 1 },
    { draw: drawSaxophonist, share: -0.36, distance: 0.52, depth: 0.03, scale: 0.97, needs: 1.4 },
    { draw: drawTrumpeter, share: 0.94, distance: 1.36, depth: 0.03, scale: 0.97, needs: 1.4 },
    { draw: drawBassist, share: 1.1, distance: 1.78, depth: 0.05, scale: 0.98, needs: 2 },
  ],
  /** For the quiet evenings. */
  strings: [
    { draw: drawPianist, share: -0.62, distance: 1.08, depth: 0.035, scale: 1 },
    { draw: drawGuitarist, share: 0.88, distance: 1.16, depth: 0.04, scale: 0.98, needs: 1.1 },
    { draw: drawViolinist, share: 0.48, distance: 0.58, depth: 0.03, scale: 0.97 },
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

/** How far each of them reaches away from the singer, in their own size. */
const OUTWARD = new Map<DrawMusician, number>([
  [drawPianist, 0.44],
  [drawBassist, 0.2],
  [drawGuitarist, 0.4],
  [drawElectricGuitarist, 0.34],
  [drawElectricBassist, 0.24],
  [drawKeyboardist, 0.33],
  [drawCajonist, 0.35],
  [drawDrummer, 0.5],
  [drawSaxophonist, 0.4],
  [drawTrumpeter, 0.2],
  [drawViolinist, 0.33],
]);

/** A stage narrower than this many singer sizes, from the middle to its edge, is a tight fit. */
const COMFORTABLE = 1.2;
const SMALLEST = 0.74;

/** Nobody sits with an arm outside the window. */
const EDGE_PIXELS = 4;
/** People who play standing move from one foot to the other. */
const LEAN_SIZE = 0.024;
const STANDING = new Set<DrawMusician>([
  drawBassist,
  drawElectricBassist,
  drawElectricGuitarist,
  drawKeyboardist,
  drawSaxophonist,
  drawTrumpeter,
  drawViolinist,
]);
/** Somebody for whom there is room again walks into the light, and does not pop up. */
const ARRIVAL_SPEED = 5;
const UNSEEN = 0.01;

/** Closer to the singer than this, in singer sizes, a musician would only be an elbow behind them. */
const HIDDEN_WITHIN = 0.3;

/** What the picture of one musician may take up, in their own size. */
const WIDEST = 0.62;
const TALLEST = 1.06;
const BELOW_FEET = 0.03;
const RIM_SIZE = 0.005;

/** The house band, behind the singer. */
export class Band {
  private readonly presence = new Map<DrawMusician, number>();
  private readonly spotlights = new Map<DrawMusician, Spotlight>();
  private lineUp: LineUpKey | null = null;

  draw(frame: Frame, singerSize: number, lineUp: LineUpKey, deltaSeconds: number): void {
    const { isStill, layout, mood, places } = frame;
    const { centerX, halfStage, stageY, width } = layout;
    // Another band comes on while the eyes of the guests are closed.
    if (lineUp !== this.lineUp) this.presence.clear();
    this.lineUp = lineUp;
    const size = singerSize * clamp(halfStage / (singerSize * COMFORTABLE), SMALLEST, 1);
    const playing = playingOf(frame);
    const { paint } = playing;
    const stands: readonly Stand[] = LINE_UPS[lineUp];
    let hasNewcomer = false;
    for (const { depth, distance, draw, needs = 0, scale, share } of stands) {
      const edge = width / 2 - EDGE_PIXELS - size * scale * (OUTWARD.get(draw) ?? 0);
      const x = Math.sign(share) * Math.min(halfStage * Math.abs(share), size * distance, edge);
      const { singer } = places;
      const isHidden = singer !== null && Math.abs(centerX + x - singer.x) < singer.size * HIDDEN_WITHIN;
      const target = Number(halfStage >= singerSize * needs && !isHidden);
      const presence = approach(this.presence.get(draw) ?? target, target, ARRIVAL_SPEED, deltaSeconds);
      this.presence.set(draw, presence);
      if (presence * mood.band < UNSEEN) continue;
      // The first picture of somebody takes longest. One in each frame, and nobody notices that the door opens.
      const spotlight = this.spotlightOf(draw);
      if (spotlight.isNew && hasNewcomer && !isStill) continue;
      hasNewcomer ||= spotlight.isNew;
      const own = size * scale;
      const [footX, footY] = [centerX + x, stageY - size * depth];
      const box = {
        x: footX - own * WIDEST,
        y: footY - own * TALLEST,
        width: own * WIDEST * 2,
        height: own * (TALLEST + BELOW_FEET),
      };
      const lamp = { color: mood.light, strength: mood.stage, rim: own * RIM_SIZE };
      paint.save();
      paint.globalAlpha = presence * mood.band;
      spotlight.light(paint, box, lamp, (people) => {
        people.translate(footX, footY);
        people.scale(own, own);
        // Not all of them to the same side at the same time.
        if (STANDING.has(draw))
          people.rotate(Math.sin((playing.beat / SWAY_BEATS + share) * FULL_TURN) * LEAN_SIZE * playing.groove);
        draw({ ...playing, paint: people });
      });
      paint.restore();
    }
  }

  private spotlightOf(musician: DrawMusician): Spotlight {
    const known = this.spotlights.get(musician) ?? new Spotlight();
    this.spotlights.set(musician, known);
    return known;
  }
}

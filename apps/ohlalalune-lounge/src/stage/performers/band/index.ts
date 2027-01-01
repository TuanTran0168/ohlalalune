import { approach, clamp, FULL_TURN, smooth } from "@/stage/drawing/numbers";
import { Spotlight } from "@/stage/performers/spotlight";
import type { Frame } from "@/stage/room/frame";
import { hidesFace } from "@/stage/room/layout";
import { SWAY_BEATS } from "@/stage/room/mood";

import { drawAccordionist } from "./accordionist";
import { drawBassist } from "./bassist";
import { drawCajonist } from "./cajonist";
import { drawCellist } from "./cellist";
import { drawDrummer } from "./drummer";
import { drawElectricBassist } from "./electricBassist";
import { drawElectricGuitarist } from "./electricGuitarist";
import { drawFlutist } from "./flutist";
import { drawGuitarist } from "./guitarist";
import { drawKeyboardist } from "./keyboardist";
import { clothOf } from "./light";
import { LINE_UPS, type LineUpKey, type MusicianKey, OCCASIONS, type Stand } from "./lineUps";
import { dressed } from "./people";
import { drawPianist } from "./pianist";
import { type DrawMusician, playingOf } from "./playing";
import { drawSaxophonist } from "./saxophonist";
import { drawTrumpeter } from "./trumpeter";
import { drawViolinist } from "./violinist";
import { drawZitherPlayer } from "./zitherPlayer";

interface Presence {
  draw: DrawMusician;
  /** How far they reach away from the singer, in their own size. */
  reach: number;
  /** People who play standing move from one foot to the other. */
  isStanding?: boolean;
}

const MUSICIANS: Record<MusicianKey, Presence> = {
  pianist: { draw: drawPianist, reach: 0.44 },
  bassist: { draw: drawBassist, reach: 0.2, isStanding: true },
  guitarist: { draw: drawGuitarist, reach: 0.4 },
  electric_guitarist: { draw: drawElectricGuitarist, reach: 0.34, isStanding: true },
  electric_bassist: { draw: drawElectricBassist, reach: 0.24, isStanding: true },
  keyboardist: { draw: drawKeyboardist, reach: 0.33, isStanding: true },
  cajonist: { draw: drawCajonist, reach: 0.35 },
  drummer: { draw: drawDrummer, reach: 0.5 },
  saxophonist: { draw: drawSaxophonist, reach: 0.4, isStanding: true },
  trumpeter: { draw: drawTrumpeter, reach: 0.2, isStanding: true },
  violinist: { draw: drawViolinist, reach: 0.33, isStanding: true },
  cellist: { draw: drawCellist, reach: 0.3 },
  accordionist: { draw: drawAccordionist, reach: 0.24, isStanding: true },
  zither_player: { draw: drawZitherPlayer, reach: 0.38 },
  flutist: { draw: drawFlutist, reach: 0.33, isStanding: true },
};

/** A stage narrower than this many singer sizes, from the middle to its edge, is a tight fit. */
const COMFORTABLE = 1.2;
const SMALLEST = 0.74;

/** Nobody sits with an arm outside the window. */
const EDGE_PIXELS = 4;
const LEAN_SIZE = 0.024;
/** Somebody for whom there is room again walks into the light, and does not pop up. */
const ARRIVAL_SPEED = 5;
const UNSEEN = 0.01;
/** Who stands next to the singer comes on first, and the others follow while they are still walking. */
const FOLLOWS_AFTER = 0.7;
/** Where they come from, in their own size. */
const WAY_FROM_WINGS = 0.55;

/** How far a musician has come on. `place` goes from the singer (0) to the edge of the stage (1). */
const comesOn = (band: number, place: number): number => smooth(band * (1 + FOLLOWS_AFTER) - place * FOLLOWS_AFTER);

/** Closer to the singer than this, in singer sizes, a musician would only be an elbow behind them. */
const HIDDEN_WITHIN = 0.3;

/** What the picture of one musician may take up, in their own size. */
const WIDEST = 0.62;
const TALLEST = 1.06;
const BELOW_FEET = 0.03;
const RIM_SIZE = 0.005;

/** The house band, behind the singer. */
export class Band {
  private readonly presence = new Map<MusicianKey, number>();
  private readonly spotlights = new Map<MusicianKey, Spotlight>();
  private lineUp: LineUpKey | null = null;

  draw(frame: Frame, singerSize: number, lineUp: LineUpKey, deltaSeconds: number): void {
    const { isMotionReduced, isStill, layout, mood, places } = frame;
    const { centerX, halfStage, stageY, width } = layout;
    // Another band comes on while the eyes of the guests are closed.
    if (lineUp !== this.lineUp) this.presence.clear();
    this.lineUp = lineUp;
    const size = singerSize * clamp(halfStage / (singerSize * COMFORTABLE), SMALLEST, 1);
    const playing = playingOf(frame);
    const { paint } = playing;
    const stands: readonly Stand[] = LINE_UPS[lineUp];
    let hasNewcomer = false;
    for (const { depth, distance, musician, needs = 0, scale, share } of stands) {
      const { draw, isStanding = false, reach } = MUSICIANS[musician];
      const edge = width / 2 - EDGE_PIXELS - size * scale * reach;
      const x = Math.sign(share) * Math.min(halfStage * Math.abs(share), size * distance, edge);
      const own = size * scale;
      const footY = stageY - size * depth;
      const { screen, singer } = places;
      const isHidden =
        (singer !== null && Math.abs(centerX + x - singer.x) < singer.size * HIDDEN_WITHIN) ||
        // The band is sized so that those who sit fit under the player.
        (isStanding && hidesFace(screen, { x: centerX + x, y: footY }, own));
      const target = Number(halfStage >= singerSize * needs && !isHidden);
      const presence = approach(this.presence.get(musician) ?? target, target, ARRIVAL_SPEED, deltaSeconds);
      this.presence.set(musician, presence);
      const arrived = comesOn(mood.band, Math.abs(share));
      if (presence * arrived < UNSEEN) continue;
      // The first picture of somebody takes longest. One in each frame, and nobody notices that the door opens.
      const spotlight = this.spotlightOf(musician);
      if (spotlight.isNew && hasNewcomer && !isStill) continue;
      hasNewcomer ||= spotlight.isNew;
      const isComing = isMotionReduced ? 0 : 1 - arrived;
      const footX = centerX + x + Math.sign(share) * isComing * own * WAY_FROM_WINGS;
      const box = {
        x: footX - own * WIDEST,
        y: footY - own * TALLEST,
        width: own * WIDEST * 2,
        height: own * (TALLEST + BELOW_FEET),
      };
      const lamp = { color: mood.light, strength: mood.stage, rim: own * RIM_SIZE, floor: own * TALLEST };
      paint.save();
      paint.globalAlpha = presence * arrived;
      spotlight.light(paint, box, lamp, frame.theme.band, (people) => {
        people.translate(footX, footY);
        people.scale(own, own);
        // Not all of them to the same side at the same time.
        if (isStanding) people.rotate(Math.sin((playing.beat / SWAY_BEATS + share) * FULL_TURN) * LEAN_SIZE * playing.groove);
        const person = dressed(musician, OCCASIONS[lineUp]);
        const trousers = person.trousers ? clothOf(playing.colors, person.trousers) : playing.colors.trousers;
        draw({ ...playing, paint: people, isStanding, colors: { ...playing.colors, trousers } }, person);
      });
      paint.restore();
    }
  }

  private spotlightOf(musician: MusicianKey): Spotlight {
    const known = this.spotlights.get(musician) ?? new Spotlight();
    this.spotlights.set(musician, known);
    return known;
  }
}

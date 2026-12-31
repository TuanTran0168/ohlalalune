import type { TableView } from "@ohlalalune/contracts";

import type { GestureKey } from "@/live/evening";
import type { Brush } from "@/stage/drawing/brush";
import { CANDLE, type Color, CREAM, css, mix } from "@/stage/drawing/color";
import { approach, clamp, FULL_TURN } from "@/stage/drawing/numbers";
import { createRandom } from "@/stage/drawing/random";
import { text } from "@/text/vi";

import type { Frame } from "./frame";
import type { Layout } from "./layout";
import { type Body, HAND_WITH_GLASS, HOLDS, isMove, type Move, type MoveKey, MOVES } from "./moves";
import { tableTop } from "./ownTable";
import { PERSON_SHAPES, personShape } from "./person";

const CHAIRS = 4;
/** Someone without a table has one chair, in the middle. */
const ONLY_CHAIR = 1;
/** Between two chairs, in sizes of a person. */
const CHAIR_DISTANCE = 5.4;
const LARGEST_SHARE_OF_HEIGHT = 0.043;
const SIDE_MARGIN_IN_SIZES = 2;

/** How many rows sit between the table and the stage. The rest is behind the guest. */
const ROWS_AHEAD: Record<TableView["position"], number> = { near_stage: 1, middle: 3, bar_counter: 4 };
const ROWS_AHEAD_WITHOUT_TABLE = 4;

/** The shoulders show above the table, and so does what the arms do. */
const ABOVE_TABLE_IN_SIZES = 2.9;
const ARM_REACH_IN_SIZES = 3.2;
/** The hand is below the rim of the glass it holds. */
const HAND_BELOW_GLASS = 0.9;
/** After doing something or taking another chair the name is easy to see. */
const NAME_CLEAR_SECONDS = 5;
const NAME_RESTING = 0.62;
const LONGEST_NAME = 12;
const WALK_SPEED = 3.5;
const EASE_SPEED = 4;

/** Easy to find, and still darker than the stage. */
const OWN_CLOTHES: Color = [146, 76, 50];
const MATE_CLOTHES: Color = [104, 58, 66];
const HAIR: Color = [44, 23, 24];
const SKIN: Color = [214, 158, 124];

interface Mate {
  guestId: string;
  name: string;
  isYou: boolean;
  chairNumber: number;
  hair: number;
  offset: number;
  /** Where they are between the first and the last chair; follows `chairNumber`. */
  chair: number;
}

/**
 * The guest and the people at their table, seen from behind. Only they carry a
 * name, and nobody at another table is told who sits here.
 */
export class Tablemates {
  /** Changes gradually while the guest walks to another part of the room. */
  rowsAhead = ROWS_AHEAD_WITHOUT_TABLE;
  rowsAheadSoon = ROWS_AHEAD_WITHOUT_TABLE;

  private mates: Mate[] = [];
  private chairs = ONLY_CHAIR;
  private seatedAt: { table: TableView | null; guestId: string | null } | null = null;
  /** Only the last move of each person can still be seen. */
  private readonly moves = new Map<string, { key: MoveKey; startedAt: number }>();
  /** What this guest holds up or keeps doing. */
  private readonly held = new Set<GestureKey>();
  private newsAt = Number.NEGATIVE_INFINITY;
  private swaying = 0;

  sit(table: TableView | null, guestId: string | null, seconds: number): void {
    const held = this.seatedAt;
    if (held && held.table === table && held.guestId === guestId) return;
    this.seatedAt = { table, guestId };
    const seats = table?.seats.length ? table.seats : [{ guestId: guestId ?? "", displayName: "", chairNumber: ONLY_CHAIR }];
    const chairs = table?.seats.length ? CHAIRS : ONLY_CHAIR;
    const known = chairs === this.chairs ? this.mates : [];
    this.chairs = chairs;
    this.mates = seats.map((seat) => {
      const random = createRandom(seedOf(seat.guestId));
      return {
        guestId: seat.guestId,
        name: seat.displayName,
        isYou: chairs === ONLY_CHAIR || seat.guestId === guestId,
        chairNumber: seat.chairNumber,
        hair: Math.floor(random() * PERSON_SHAPES),
        offset: random() * FULL_TURN,
        chair: known.find((mate) => mate.guestId === seat.guestId)?.chair ?? seat.chairNumber,
      };
    });
    this.newsAt = seconds;
    this.rowsAheadSoon = table ? ROWS_AHEAD[table.position] : ROWS_AHEAD_WITHOUT_TABLE;
    if (!held) this.rowsAhead = this.rowsAheadSoon; // they only came in
  }

  /** What this guest does. */
  move(key: MoveKey, seconds: number): void {
    const you = this.mates.find((mate) => mate.isYou);
    if (you) this.moves.set(you.guestId, { key, startedAt: seconds });
    this.newsAt = seconds;
  }

  hold(key: GestureKey, isActive: boolean): void {
    if (isActive) this.held.add(key);
    else this.held.delete(key);
  }

  /** What somebody else at the table does. */
  moveMate(guestId: string, key: GestureKey, seconds: number): void {
    const mate = this.mates.find((candidate) => candidate.guestId === guestId);
    // A glass that clinks was raised first.
    const seen = key === "clink_glass" ? "raise_glass" : key;
    if (mate && !mate.isYou && isMove(seen)) this.moves.set(guestId, { key: seen, startedAt: seconds });
  }

  /** The part of the last row that would hide the people at this table. */
  clearing(layout: Layout): { from: number; to: number } {
    const size = sizeOf(layout, this.chairs);
    const half = ((this.chairs - 1) / 2) * CHAIR_DISTANCE * size + size * 3.2;
    return { from: layout.centerX - half, to: layout.centerX + half };
  }

  /** Where the glass goes when this guest drinks. */
  ownMouth(layout: Layout): { x: number; y: number } {
    const size = sizeOf(layout, this.chairs);
    const you = this.mates.find((mate) => mate.isYou);
    const x = you ? this.placeOf(you, layout, size) : layout.centerX;
    return {
      x: x + freeSide(x, size, layout) * size * HAND_WITH_GLASS.x,
      y: heightOf(layout, size) + size * (HAND_WITH_GLASS.y + HAND_BELOW_GLASS),
    };
  }

  /** Goes on with everything that takes a moment. */
  advance(deltaSeconds: number, isMotionReduced: boolean): void {
    this.swaying = approach(this.swaying, Number(this.held.has("sway")), EASE_SPEED, deltaSeconds);
    this.rowsAhead = approach(this.rowsAhead, this.rowsAheadSoon, WALK_SPEED, deltaSeconds);
    for (const mate of this.mates) {
      mate.chair = isMotionReduced ? mate.chairNumber : approach(mate.chair, mate.chairNumber, WALK_SPEED, deltaSeconds);
    }
  }

  draw(frame: Frame): void {
    const { layout } = frame;
    const size = sizeOf(layout, this.chairs);
    for (const mate of this.mates) {
      this.drawMate(frame, mate, this.placeOf(mate, layout, size), size);
    }
    // Names come last, so that no shoulder hides one.
    for (const mate of this.mates) this.drawName(frame, mate, this.placeOf(mate, layout, size), size);
  }

  private placeOf({ chair }: Mate, { centerX }: Layout, size: number): number {
    return centerX + (chair - (this.chairs + 1) / 2) * CHAIR_DISTANCE * size;
  }

  private drawMate(frame: Frame, mate: Mate, x: number, size: number): void {
    const { brush, isMotionReduced, layout, mood, seconds } = frame;
    const { paint } = brush;
    const y = heightOf(layout, size);
    const last = this.moves.get(mate.guestId);
    const passed = last ? seconds - last.startedAt : 0;
    const move: Move | null = last && passed >= 0 && passed < MOVES[last.key].seconds ? MOVES[last.key] : null;
    const swing = isMotionReduced ? 0 : 0.02 * mood.groove + (mate.isYou ? 0.15 * this.swaying : 0);
    const sway = Math.sin((mood.beat * Math.PI) / 2 + (mate.isYou ? 0 : mate.offset)) * swing;
    const jump = isMotionReduced ? 0 : (move?.jump?.(passed) ?? 0) * size;

    if (mate.isYou) brush.addLight(() => brush.glow(x, y, size * 5, size * 4.4, CANDLE, 0.18));
    paint.save();
    paint.translate(x + sway * size * 5, y - jump);
    paint.rotate(sway);
    paint.scale(size, size);
    const clothes = mate.isYou ? OWN_CLOTHES : MATE_CLOTHES;
    const lit = mix(clothes, mood.light, 0.14 * mood.stage);
    paint.save();
    paint.scale(freeSide(x, size, layout), 1);
    const body: Body = {
      brush,
      isMotionReduced,
      isOwn: mate.isYou,
      reach: (side, elbow, hand) => drawArm(brush, lit, side, elbow, hand),
    };
    if (move) move.draw(body, passed);
    else if (mate.isYou) for (const key of this.held) HOLDS[key]?.(body);
    paint.restore();
    const shape = personShape(mate.hair);
    // The light of the stage draws an edge around everybody; the guest's own is the brightest.
    paint.lineJoin = "round";
    paint.lineWidth = mate.isYou ? 0.3 : 0.18;
    paint.strokeStyle = css(mate.isYou ? CANDLE : mix(mood.light, CREAM, 0.4), mate.isYou ? 0.95 : 0.5);
    paint.stroke(shape.whole);
    paint.fillStyle = css(lit);
    paint.fill(shape.body);
    paint.fillStyle = css(mix(HAIR, mood.light, 0.08 * mood.stage));
    paint.fill(shape.hair);
    paint.restore();
  }

  private drawName({ brush: { paint }, layout, seconds }: Frame, mate: Mate, x: number, size: number): void {
    const words = mate.isYou ? text.table.youHere : shorten(mate.name);
    const passed = seconds - this.newsAt;
    const isNews = passed >= 0 && passed < NAME_CLEAR_SECONDS;
    const fontSize = clamp(size * 0.72, 12, 17);
    const y = heightOf(layout, size) - size * 2.1 - fontSize;
    paint.save();
    paint.globalAlpha = isNews ? 1 : NAME_RESTING;
    paint.font = `${mate.isYou ? 700 : 400} ${fontSize}px "Be Vietnam Pro", sans-serif`;
    paint.textAlign = "center";
    paint.textBaseline = "middle";
    const half = paint.measureText(words).width / 2 + fontSize * 0.6;
    const tall = fontSize * 0.85;
    paint.fillStyle = mate.isYou ? css(CANDLE) : "#1b0a10cc";
    paint.beginPath();
    paint.roundRect(x - half, y - tall, half * 2, tall * 2, tall);
    if (mate.isYou) {
      paint.moveTo(x - tall * 0.5, y + tall - 1);
      paint.lineTo(x, y + tall * 1.6);
      paint.lineTo(x + tall * 0.5, y + tall - 1);
    }
    paint.fill();
    paint.fillStyle = mate.isYou ? "#2a1012" : css(CREAM);
    paint.fillText(words, x, y + fontSize * 0.06);
    paint.restore();
  }
}

function drawArm(brush: Brush, sleeve: Color, side: 1 | -1, elbow: readonly [number, number], hand: readonly [number, number]) {
  const { paint } = brush;
  paint.lineCap = "round";
  paint.lineJoin = "round";
  paint.strokeStyle = css(sleeve);
  paint.lineWidth = 0.75;
  paint.beginPath();
  paint.moveTo(side * 1.75, 2.8);
  paint.lineTo(side * elbow[0], elbow[1]);
  paint.lineTo(side * hand[0], hand[1]);
  paint.stroke();
  brush.dot(side * hand[0], hand[1], 0.42, css(SKIN));
}

function sizeOf({ usable, width }: Layout, chairs: number): number {
  const widest = width / ((chairs - 1) * CHAIR_DISTANCE + 2 * SIDE_MARGIN_IN_SIZES + 1);
  return Math.min(usable * LARGEST_SHARE_OF_HEIGHT, widest);
}

/** An arm that is raised at the edge of the window would not be seen. */
const freeSide = (x: number, size: number, { width }: Layout): 1 | -1 => (x + size * ARM_REACH_IN_SIZES > width ? -1 : 1);

const heightOf = (layout: Layout, size: number) => tableTop(layout) - size * ABOVE_TABLE_IN_SIZES;

const shorten = (name: string) => (name.length > LONGEST_NAME ? `${name.slice(0, LONGEST_NAME - 1).trimEnd()}…` : name);

/** Everybody at the table sees the same hair on the same guest. */
function seedOf(guestId: string): number {
  let seed = 0;
  for (const letter of guestId) seed = (Math.imul(seed, 31) + letter.charCodeAt(0)) >>> 0;
  return seed;
}

/** Arms and legs: two bones and a joint, always fixed to the body they belong to. */
import type { Paint } from "@/stage/drawing/brush";
import { type Color, css, mix } from "@/stage/drawing/color";
import { clamp, FULL_TURN, type Point } from "@/stage/drawing/numbers";

import { fold } from "./modelling";

/** From the edge of a limb to where the lamps hit it: how wide, how far towards the light, and how bright. */
const ROUNDING = [
  [1, 0, 0],
  [0.86, 0.035, 0.24],
  [0.72, 0.065, 0.46],
  [0.56, 0.095, 0.68],
  [0.38, 0.125, 0.86],
  [0.2, 0.15, 1],
] as const;
export interface Limb {
  /** How wide it is where it starts, at the joint and where it ends. */
  widths: readonly [number, number, number];
  bright: Color;
  shade: Color;
  /** Where its cloth is creased, as shares of its length. */
  creases?: readonly number[];
}

/** How far before and after an elbow or a knee the bend begins, as a share of the shorter bone. */
const BEND_SHARE = 0.34;
const BEND_STEPS = 5;

interface Section {
  x: number;
  y: number;
  alongX: number;
  alongY: number;
  half: number;
}

type Spine = readonly [Section, ...Section[]];

const apart = (one: Section, other: Section) => Math.hypot(other.x - one.x, other.y - one.y);

const towards = ([x, y]: Point, [toX, toY]: Point, distance: number): Point => {
  const length = Math.hypot(toX - x, toY - y) || 1;
  return [x + ((toX - x) * distance) / length, y + ((toY - y) * distance) / length];
};

/** The middle of a limb: two straight bones, and a joint that is round and not a corner. */
function spineOf([from, joint, to]: readonly [Point, Point, Point], [thick, middle, thin]: Limb["widths"]): Spine {
  const upper = Math.hypot(joint[0] - from[0], joint[1] - from[1]);
  const lower = Math.hypot(to[0] - joint[0], to[1] - joint[1]);
  const reach = Math.min(upper, lower) * BEND_SHARE;
  const [before, after] = [towards(joint, from, reach), towards(joint, to, reach)];
  const points: { at: Point; half: number }[] = [{ at: from, half: thick / 2 }];
  for (let step = 0; step <= BEND_STEPS; step += 1) {
    const part = step / BEND_STEPS;
    const rest = 1 - part;
    const at = (axis: 0 | 1) => rest * rest * before[axis] + 2 * rest * part * joint[axis] + part * part * after[axis];
    points.push({ at: [at(0), at(1)], half: middle / 2 });
  }
  points.push({ at: to, half: thin / 2 });
  const sections = points.map(({ at: [x, y], half }, index): Section => {
    const [backX, backY] = points[index - 1]?.at ?? [x, y];
    const [nextX, nextY] = points[index + 1]?.at ?? [x, y];
    const length = Math.hypot(nextX - backX, nextY - backY) || 1;
    return { x, y, alongX: (nextX - backX) / length, alongY: (nextY - backY) / length, half };
  });
  return sections as [Section, ...Section[]];
}

/** The place at a share of the whole length. */
function sectionAt([first, ...others]: Spine, part: number): Section {
  const length = others.reduce(({ at, sum }, next) => ({ at: next, sum: sum + apart(at, next) }), { at: first, sum: 0 }).sum;
  let [from, rest] = [first, length * part];
  for (const to of others) {
    const step = apart(from, to);
    if (rest <= step) {
      const share = step > 0 ? rest / step : 0;
      const between = (one: number, other: number) => one + (other - one) * share;
      return {
        x: between(from.x, to.x),
        y: between(from.y, to.y),
        alongX: between(from.alongX, to.alongX),
        alongY: between(from.alongY, to.alongY),
        half: between(from.half, to.half),
      };
    }
    [from, rest] = [to, rest - step];
  }
  return from;
}

/**
 * An arm or a leg: two bones and the joint between them. It starts round, as a
 * shoulder does, and is cut off where it ends. Every piece is filled on its
 * own, so an arm that is folded up completely still has an elbow.
 */
export function roundLimb(
  paint: Paint,
  joints: readonly [Point, Point, Point],
  { bright, creases = [], shade, widths }: Limb,
): void {
  const spine = spineOf(joints, widths);
  const [thick] = widths;
  const [start] = spine;
  for (const [share, towardsLight, brightness] of ROUNDING) {
    paint.fillStyle = css(mix(shade, bright, brightness), 1);
    const shift = thick * towardsLight;
    const lit = spine.map((section) => ({
      ...section,
      x: section.x - shift * section.alongY ** 2,
      y: section.y - shift * section.alongX ** 2,
      half: section.half * share,
    }));
    paint.beginPath();
    for (const [index, { alongX, alongY, half, x, y }] of lit.entries()) {
      const next = lit[index + 1];
      if (!next) break;
      paint.moveTo(x + half, y);
      paint.arc(x, y, half, 0, FULL_TURN);
      // The same way round as the circles, so that no overlap becomes a hole.
      paint.moveTo(x + alongY * half, y - alongX * half);
      paint.lineTo(next.x + next.alongY * next.half, next.y - next.alongX * next.half);
      paint.lineTo(next.x - next.alongY * next.half, next.y + next.alongX * next.half);
      paint.lineTo(x - alongY * half, y + alongX * half);
      paint.closePath();
    }
    // Every layer reaches the end of the shoulder, or the shoulder would look like a ball.
    const back = start.half * (1 - share);
    const [topX, topY] = [start.x - shift - start.alongX * back, start.y - shift - start.alongY * back];
    paint.moveTo(topX + start.half * share, topY);
    paint.arc(topX, topY, start.half * share, 0, FULL_TURN);
    paint.fill();
  }
  foldWhereItLies(paint, joints, widths, shade);
  if (creases.length === 0) return;
  fold(paint, shade, thick * 0.07, 0.75, () => {
    for (const part of creases) {
      const { alongX, alongY, half, x, y } = sectionAt(spine, part);
      paint.moveTo(x + alongY * half * 0.85, y - alongX * half * 0.85);
      paint.quadraticCurveTo(
        x + alongX * half * 0.5,
        y + alongY * half * 0.5,
        x - alongY * half * 0.35,
        y + alongX * half * 0.35,
      );
    }
  });
}

/** From here on, a forearm begins to lie over its upper arm. 1 is straight, -1 is folded up. */
const FOLDED_FROM = 0.1;

/** A forearm that lies over its upper arm throws a shade on it, or both would melt into one. */
function foldWhereItLies(
  paint: Paint,
  [from, joint, to]: readonly [Point, Point, Point],
  [thick, middle, thin]: Limb["widths"],
  shade: Color,
): void {
  const [upX, upY] = towards([0, 0], [joint[0] - from[0], joint[1] - from[1]], 1);
  const [downX, downY] = towards([0, 0], [to[0] - joint[0], to[1] - joint[1]], 1);
  const folded = Math.min(1, FOLDED_FROM - (upX * downX + upY * downY));
  if (folded <= 0) return;
  const side = upX * downY - upY * downX > 0 ? 1 : -1;
  const edge = (point: Point, half: number): Point => [point[0] - side * downY * half, point[1] + side * downX * half];
  const [start, end] = [edge(towards(joint, to, middle * 0.35), middle * 0.46), edge(to, thin * 0.5)];
  fold(paint, shade, thick * 0.09, folded, () => {
    paint.moveTo(...start);
    paint.lineTo(...end);
  });
}

/** What is left of an arm where its sleeve ends, at this share of its length. */
export function cutOff([from, elbow, wrist]: readonly [Point, Point, Point], share: number): readonly [Point, Point, Point] {
  const along = (one: Point, other: Point, part: number): Point => [
    one[0] + (other[0] - one[0]) * part,
    one[1] + (other[1] - one[1]) * part,
  ];
  const upper = Math.hypot(elbow[0] - from[0], elbow[1] - from[1]);
  const lower = Math.hypot(wrist[0] - elbow[0], wrist[1] - elbow[1]);
  const length = (upper + lower) * share;
  if (length > upper) return [from, elbow, along(elbow, wrist, (length - upper) / lower)];
  return [from, along(from, elbow, length / upper / 2), along(from, elbow, length / upper)];
}

/** How far a shoulder and a wrist can be apart before the arm would have to grow. */
const STRAIGHTEST = 0.995;

/** Where an elbow goes of the two places there are: most hang down, and some point away from the body. */
export type ElbowPlace = "down" | "out";
/** How much each of them cares for outwards and for down. */
const ELBOW_PLACES: Record<ElbowPlace, Point> = { down: [0.6, 1], out: [1, 0] };

/**
 * Where the elbow is when the shoulder and the wrist are known: bones keep
 * their length, and nobody has to place an elbow by hand.
 */
export function elbowAt(
  shoulder: Point,
  wrist: Point,
  [upper, lower]: readonly [number, number],
  side: -1 | 1,
  place: ElbowPlace = "down",
): Point {
  const [dx, dy] = [wrist[0] - shoulder[0], wrist[1] - shoulder[1]];
  const reach = Math.hypot(dx, dy) || 1;
  const distance = clamp(reach, Math.abs(upper - lower), (upper + lower) * STRAIGHTEST);
  const along = (upper ** 2 - lower ** 2 + distance ** 2) / (2 * distance);
  const aside = Math.sqrt(Math.max(0, upper ** 2 - along ** 2));
  const [unitX, unitY] = [dx / reach, dy / reach];
  const at = (turn: -1 | 1): Point => [
    shoulder[0] + unitX * along - unitY * aside * turn,
    shoulder[1] + unitY * along + unitX * aside * turn,
  ];
  const [out, down] = ELBOW_PLACES[place];
  const fits = ([x, y]: Point) => x * side * out + y * down;
  const [one, other] = [at(1), at(-1)];
  return fits(one) > fits(other) ? one : other;
}

import type { GestureKey } from "@/live/evening";
import type { Brush } from "@/stage/drawing/brush";

import { SIP_SECONDS } from "./ownTable";

export type Point = readonly [x: number, y: number];

/** What a move can do with somebody's arms. One unit is about half a head, and up is negative. */
export interface Body {
  brush: Brush;
  /** One arm: 1 is the right one. On that side of the body `x` is positive. */
  reach(side: 1 | -1, elbow: Point, hand: Point): void;
  isMotionReduced: boolean;
  /** The guest reaches for the glass on their own table, in front of it. */
  isOwn: boolean;
}

export interface Move {
  /** How long it takes, with raising and lowering the arms. */
  seconds: number;
  draw(body: Body, passed: number): void;
  /** How far the feet leave the floor. */
  jump?(passed: number): number;
}

/** Where the hand holds the glass when it is at the mouth. */
export const HAND_WITH_GLASS = { x: 2.1, y: -1.1 };
const HAND_AT_TABLE = 2.6;
const CLAP_SECONDS = 0.28;
const OPEN_HANDS = 0.75;
const CHEERS_PER_SECOND = 1.75;

/** Open, together, and open again. */
function handsApart(passed: number, isMotionReduced: boolean): number {
  if (isMotionReduced || passed >= CLAP_SECONDS) return OPEN_HANDS;
  return OPEN_HANDS * Math.abs(Math.cos((passed / CLAP_SECONDS) * Math.PI));
}

/** What a gesture looks like on the person who makes it. A new one is one entry here. */
export const MOVES = {
  clap: {
    // The hands stay up for a moment, ready for the next clap.
    seconds: 1.1,
    draw(body, passed) {
      const apart = handsApart(passed, body.isMotionReduced);
      for (const side of [-1, 1] as const) body.reach(side, [2.55, 0.9], [0.3 + apart, -1.75]);
    },
  },
  cheer: {
    seconds: 1.8,
    draw(body, passed) {
      const wave = body.isMotionReduced ? 0 : Math.sin(passed * 11) * 0.25;
      for (const side of [-1, 1] as const) body.reach(side, [2.4, 0.6], [2.5 + side * wave, -2.1]);
    },
    jump: (passed) => Math.abs(Math.sin(passed * Math.PI * CHEERS_PER_SECOND)) * 0.35,
  },
  toss_flower: {
    seconds: 0.7,
    draw: (body) => body.reach(1, [2.6, 0.4], [2.3, -2.2]),
  },
  raise_glass: {
    seconds: SIP_SECONDS,
    draw(body, passed) {
      if (body.isOwn) return;
      const lifted = Math.sin((passed / SIP_SECONDS) * Math.PI);
      const y = HAND_AT_TABLE + (HAND_WITH_GLASS.y - HAND_AT_TABLE) * lifted;
      body.brush.paint.fillStyle = "#f09a4fdd";
      body.brush.paint.fillRect(HAND_WITH_GLASS.x - 0.42, y - 1.3, 0.85, 1.1);
      body.reach(1, [2.7, 1.4], [HAND_WITH_GLASS.x, y]);
    },
  },
} satisfies Partial<Record<GestureKey, Move>>;

export type MoveKey = keyof typeof MOVES;

export const isMove = (key: GestureKey): key is MoveKey => key in MOVES;

/** What is held up for as long as the guest wants. */
export const HOLDS: Partial<Record<GestureKey, (body: Body, raised: number) => void>> = {
  phone_light({ brush, reach }, raised) {
    reach(1, [2.6, 0.7], [2.2, -1.6]);
    brush.paint.globalAlpha = raised;
    brush.paint.fillStyle = "#1c1014";
    brush.paint.fillRect(1.8, -3.1, 0.85, 1.5);
    brush.dot(2.22, -2.7, 0.24, "#fffaf0");
    brush.paint.globalAlpha = 1;
    brush.addLight(() => brush.glow(2.22, -2.7, 3, 3, [255, 240, 214], 0.75 * raised));
  },
};

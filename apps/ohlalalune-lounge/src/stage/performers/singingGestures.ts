import { FULL_TURN, type Point } from "@/stage/drawing/numbers";

/** Where the free arm of the singer goes. Lengths are shares of their height. */
export interface FreeArm {
  /** From the shoulder: how far out, and at which height. */
  elbow: Point;
  hand: Point;
}

export const AT_THE_SIDE: FreeArm = { elbow: [0.065, -0.63], hand: [-0.15, -0.52] };

/** What the free arm does during a phrase. A new gesture is one entry here, and one place in `PHRASES`. */
const GESTURES = {
  rest: AT_THE_SIDE,
  open: { elbow: [0.095, -0.68], hand: [-0.27, -0.7] },
  heart: { elbow: [0.085, -0.6], hand: [-0.025, -0.69] },
  /** Both hands on the microphone, for the quiet lines. */
  microphone: { elbow: [0.05, -0.61], hand: [0.024, -0.775] },
  offer: { elbow: [0.06, -0.62], hand: [-0.21, -0.605] },
  high: { elbow: [0.125, -0.79], hand: [-0.25, -0.945] },
  /** To somebody at the tables. */
  point: { elbow: [0.07, -0.66], hand: [-0.255, -0.76] },
  hip: { elbow: [0.12, -0.63], hand: [-0.088, -0.49] },
  /** The hand that holds back a tear, or a lock of hair. */
  cheek: { elbow: [0.1, -0.63], hand: [-0.075, -0.84] },
  low: { elbow: [0.085, -0.62], hand: [-0.215, -0.5] },
} satisfies Record<string, FreeArm>;

type GestureName = keyof typeof GESTURES;

/** Two bars of four. */
export const BEATS_IN_PHRASE = 8;
/** Quiet lines first, and the big ones where a chorus usually is. */
const MANNERS = {
  heartfelt: ["rest", "offer", "heart", "open", "microphone", "open", "high", "heart"],
  grand: ["low", "open", "high", "offer", "heart", "high", "open", "high"],
  shy: ["rest", "microphone", "heart", "microphone", "cheek", "low", "heart", "microphone"],
  playful: ["hip", "point", "open", "hip", "cheek", "point", "high", "low"],
  cool: ["rest", "low", "hip", "point", "rest", "microphone", "low", "offer"],
} satisfies Record<string, readonly GestureName[]>;

/** How somebody moves while they sing. */
export type Manner = keyof typeof MANNERS;

/** How far the hand drifts while it stays where it is, as a share of the height. */
const DRIFT_SIZE = 0.011;
const DRIFT_BEATS = 4;

/** Everybody in the room counts the same beats, so everybody sees the same gesture. */
export function gestureAt(beat: number, manner: Manner): FreeArm {
  const phrases: readonly GestureName[] = MANNERS[manner];
  const phrase = Math.max(0, Math.floor(beat / BEATS_IN_PHRASE)) % phrases.length;
  const { elbow, hand }: FreeArm = GESTURES[phrases[phrase] ?? "rest"];
  const drift = (beat / DRIFT_BEATS) * FULL_TURN;
  return {
    elbow: [elbow[0] + Math.sin(drift) * DRIFT_SIZE * 0.6, elbow[1]],
    hand: [hand[0] + Math.sin(drift) * DRIFT_SIZE, hand[1] + Math.cos(drift * 2) * DRIFT_SIZE * 0.7],
  };
}

const between = ([x, y]: Point, [toX, toY]: Point, part: number): Point => [x + (toX - x) * part, y + (toY - y) * part];

/** From one place to the other, by a part of the way. */
export const armBetween = (from: FreeArm, to: FreeArm, part: number): FreeArm => ({
  elbow: between(from.elbow, to.elbow, part),
  hand: between(from.hand, to.hand, part),
});

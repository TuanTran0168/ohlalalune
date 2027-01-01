import { FULL_TURN, type Point } from "@/stage/drawing/numbers";

/** Where the free arm of the singer goes. Lengths are shares of their height. */
export interface FreeArm {
  /** Where the elbow is: how far out from the shoulder, and at which height. */
  elbow: Point;
  hand: Point;
}

export const AT_THE_SIDE: FreeArm = { elbow: [0.045, -0.617], hand: [-0.146, -0.47] };

/** What the free arm does during a phrase. A new gesture is one entry here, and one place in `PHRASES`. */
const GESTURES = {
  rest: AT_THE_SIDE,
  open: { elbow: [0.105, -0.66], hand: [-0.335, -0.71] },
  heart: { elbow: [0.062, -0.63], hand: [-0.024, -0.69] },
  /** Both hands on the microphone, for the quiet lines. */
  microphone: { elbow: [0.012, -0.668], hand: [0.006, -0.77] },
  offer: { elbow: [0.06, -0.63], hand: [-0.3, -0.61] },
  high: { elbow: [0.14, -0.79], hand: [-0.28, -0.935] },
  /** To somebody at the tables. */
  point: { elbow: [0.1, -0.68], hand: [-0.32, -0.77] },
  hip: { elbow: [0.1, -0.655], hand: [-0.1, -0.53] },
  /** The hand that holds back a tear, or a lock of hair. */
  cheek: { elbow: [0.065, -0.7], hand: [-0.072, -0.835] },
  low: { elbow: [0.065, -0.628], hand: [-0.235, -0.5] },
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

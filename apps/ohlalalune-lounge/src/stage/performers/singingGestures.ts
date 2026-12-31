import type { Point } from "@/stage/drawing/numbers";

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
} satisfies Record<string, FreeArm>;

type GestureName = keyof typeof GESTURES;

/** Two bars of four. */
export const BEATS_IN_PHRASE = 8;
/** Quiet lines first, and the big ones where a chorus usually is. */
const PHRASES: readonly GestureName[] = ["rest", "offer", "heart", "open", "microphone", "open", "high", "heart"];

/** Everybody in the room counts the same beats, so everybody sees the same gesture. */
export function gestureAt(beat: number): FreeArm {
  const phrase = Math.max(0, Math.floor(beat / BEATS_IN_PHRASE)) % PHRASES.length;
  return GESTURES[PHRASES[phrase] ?? "rest"];
}

const between = ([x, y]: Point, [toX, toY]: Point, part: number): Point => [x + (toX - x) * part, y + (toY - y) * part];

/** From one place to the other, by a part of the way. */
export const armBetween = (from: FreeArm, to: FreeArm, part: number): FreeArm => ({
  elbow: between(from.elbow, to.elbow, part),
  hand: between(from.hand, to.hand, part),
});

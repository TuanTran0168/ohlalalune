export type Point = readonly [x: number, y: number];

export const FULL_TURN = Math.PI * 2;

export const clamp = (value: number, low: number, high: number) => Math.min(high, Math.max(low, value));

/** Eases 0 to 1 with a gentle start and end. */
export function smooth(value: number): number {
  const x = clamp(value, 0, 1);
  return x * x * (3 - 2 * x);
}

/** Moves towards a target at a speed that does not depend on the frame rate. */
export const approach = (value: number, target: number, speed: number, deltaSeconds: number) =>
  value + (target - value) * (1 - Math.exp(-deltaSeconds * speed));

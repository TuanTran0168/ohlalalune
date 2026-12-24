const FIRST_WAIT = 500;
const LONGEST_WAIT = 15_000;

/**
 * How long to wait before attempt number `attempt` (from 0). The random part
 * keeps thousands of browsers from coming back in the same second.
 */
export function waitBefore(attempt: number, random: () => number = Math.random): number {
  const ceiling = Math.min(LONGEST_WAIT, FIRST_WAIT * 2 ** attempt);
  return ceiling / 2 + random() * (ceiling / 2);
}

import { recall, remember } from "@/components/common/remembered";

const SLEEPS_AT_KEY = "sleepsAt";

/** Who walks into the next room, or loads the page again, still wants to sleep. */
export function recallSleep(): number | null {
  const stored = Number.parseInt(recall(SLEEPS_AT_KEY) ?? "", 10);
  return stored > Date.now() ? stored : null;
}

export const rememberSleep = (atMilliseconds: number | null) => remember(SLEEPS_AT_KEY, String(atMilliseconds ?? ""));

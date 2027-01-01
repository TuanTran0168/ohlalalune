import { useState } from "react";

import { explain } from "@/text/format";

interface Attempts {
  /** Tells whether it went well. What went wrong is in `problem`. */
  attempt(work: () => Promise<unknown>): Promise<boolean>;
  isBusy: boolean;
  problem: string | null;
}

/** For buttons that wait for an answer: they rest meanwhile, and a refusal is put into words. */
export function useAttempt(wordsFor: (error: unknown) => string | null = explain): Attempts {
  const [isBusy, setIsBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const attempt = async (work: () => Promise<unknown>) => {
    setIsBusy(true);
    setProblem(null);
    try {
      await work();
      return true;
    } catch (error) {
      setProblem(wordsFor(error));
      return false;
    } finally {
      setIsBusy(false);
    }
  };
  return { attempt, isBusy, problem };
}

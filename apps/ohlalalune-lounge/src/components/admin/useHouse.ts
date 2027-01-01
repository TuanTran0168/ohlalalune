import { useCallback, useEffect, useState } from "react";

import { RefusedError } from "@/api/call";
import { useAttempt } from "@/components/common/useAttempt";
import { houseText } from "@/text/house";

export const explainToStaff = (error: unknown): string =>
  (error instanceof RefusedError ? houseText.problems[error.code] : undefined) ?? houseText.problems.other ?? "";

export const isSignedOut = (error: unknown): boolean => error instanceof RefusedError && error.code === "no_staff_session";

/** Reads something again and again while it is on screen. */
export function useFresh<Answer>(read: () => Promise<Answer>, every: number, onSignedOut: () => void) {
  const [answer, setAnswer] = useState<Answer | null>(null);
  const [isUnavailable, setIsUnavailable] = useState(false);
  const refresh = useCallback(async () => {
    try {
      setAnswer(await read());
      setIsUnavailable(false);
    } catch (error) {
      if (isSignedOut(error)) onSignedOut();
      else setIsUnavailable(true);
    }
  }, [onSignedOut, read]);
  useEffect(() => {
    // Asked in a timer, so that the first answer arrives after this effect.
    const first = setTimeout(refresh);
    const timer = setInterval(refresh, every);
    return () => {
      clearTimeout(first);
      clearInterval(timer);
    };
  }, [every, refresh]);
  return { answer, isUnavailable, refresh };
}

/** Runs one change at a time and keeps the reason when it is refused. */
export function useChange(onSignedOut: () => void) {
  const { attempt, isBusy, problem } = useAttempt((error) => {
    if (!isSignedOut(error)) return explainToStaff(error);
    onSignedOut();
    return null;
  });
  return { change: attempt, isBusy, problem };
}

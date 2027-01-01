import { type Dispatch, type SetStateAction, useEffect, useState } from "react";

/** A music room goes on to the next song every few minutes. */
const REFRESH_EVERY = 60_000;

interface Asked<Answer> {
  answer: Answer | null;
  /** For what the guest just changed; the next answer comes within a minute. */
  setAnswer: Dispatch<SetStateAction<Answer | null>>;
  isUnavailable: boolean;
}

/** Asks the Director, and again every minute while the page is open. `ask` must stay the same function. */
export function useAnswer<Answer>(ask: () => Promise<Answer>): Asked<Answer> {
  const [answer, setAnswer] = useState<Answer | null>(null);
  const [isUnavailable, setIsUnavailable] = useState(false);
  useEffect(() => {
    let isGone = false;
    const read = () =>
      ask().then(
        (latest) => {
          if (isGone) return;
          setAnswer(latest);
          setIsUnavailable(false);
        },
        () => !isGone && setIsUnavailable(true),
      );
    void read();
    const timer = setInterval(() => void read(), REFRESH_EVERY);
    return () => {
      isGone = true;
      clearInterval(timer);
    };
  }, [ask]);
  return { answer, setAnswer, isUnavailable };
}

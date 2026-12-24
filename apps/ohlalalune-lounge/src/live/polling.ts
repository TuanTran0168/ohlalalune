const sleep = (milliseconds: number) => new Promise((done) => setTimeout(done, milliseconds));

/**
 * Asks again and again until the answer is the wanted one, and returns the last
 * answer. A question that fails is asked again: the connection may come back.
 * The signal ends it early, for a page that was left.
 */
export async function askUntil<Answer>(
  ask: () => Promise<Answer>,
  isWanted: (answer: Answer) => boolean,
  { every, signal, within }: { every: number; within: number; signal?: AbortSignal },
): Promise<Answer> {
  const deadline = Date.now() + within;
  for (;;) {
    signal?.throwIfAborted();
    const isLast = Date.now() + every >= deadline;
    try {
      const answer = await ask();
      if (isWanted(answer) || isLast) return answer;
    } catch (error) {
      if (isLast) throw error;
    }
    await sleep(every);
  }
}

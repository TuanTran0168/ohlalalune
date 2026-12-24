const sleep = (milliseconds: number) => new Promise((done) => setTimeout(done, milliseconds));

/**
 * Asks again and again until the answer is the wanted one, and returns the last
 * answer. A question that fails is asked again: the connection may come back.
 */
export async function askUntil<Answer>(
  ask: () => Promise<Answer>,
  isWanted: (answer: Answer) => boolean,
  { every, within }: { every: number; within: number },
): Promise<Answer> {
  const deadline = Date.now() + within;
  for (;;) {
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

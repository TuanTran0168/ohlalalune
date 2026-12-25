/** Leaves most of a frame for drawing. */
const PIECE_MILLISECONDS = 5;

/**
 * Does long work a little at a time, so that nothing on the screen stops for it.
 * The work says with `yield` where it can be interrupted.
 */
export async function inPieces<Result>(work: Generator<undefined, Result>): Promise<Result> {
  let startedAt = performance.now();
  for (;;) {
    const step = work.next();
    if (step.done) return step.value;
    if (performance.now() - startedAt < PIECE_MILLISECONDS) continue;
    await new Promise((resume) => setTimeout(resume));
    startedAt = performance.now();
  }
}

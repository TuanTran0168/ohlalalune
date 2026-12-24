export const SAMPLES_PER_ROUND = 6;

interface Sample {
  offset: number;
  latency: number;
}

/** Milliseconds since 1970 that never jump, unlike `Date.now`. */
export const localNow = () => performance.timeOrigin + performance.now();

/**
 * Knows what time it is on the server. Of each round it believes the fastest
 * answer, because a slow one says little about when it was written.
 */
export class ServerClock {
  private offset = 0;
  private samples: Sample[] = [];
  private isMeasured = false;

  constructor(private readonly now: () => number = localNow) {}

  serverNow(): number {
    return this.now() + this.offset;
  }

  localTime(): number {
    return this.now();
  }

  /** A first guess from any message, until the clock is measured. */
  guess(serverTime: number): void {
    if (!this.isMeasured) this.offset = serverTime - this.now();
  }

  startRound(): void {
    this.samples = [];
  }

  /** The four times of one question: asked, received, answered, arrived. */
  addSample(asked: number, received: number, answered: number, arrived: number): void {
    this.samples.push({
      offset: (received - asked + (answered - arrived)) / 2,
      latency: arrived - asked - (answered - received),
    });
    if (this.samples.length < SAMPLES_PER_ROUND) return;
    const best = this.samples.reduce((fastest, sample) => (sample.latency < fastest.latency ? sample : fastest));
    this.offset = best.offset;
    this.isMeasured = true;
    this.samples = [];
  }
}

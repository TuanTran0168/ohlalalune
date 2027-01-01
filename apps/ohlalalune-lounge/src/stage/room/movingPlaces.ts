import { approach, clamp, smooth } from "@/stage/drawing/numbers";

import type { Layout, Rectangle, StagePlaces } from "./layout";
import type { Mood } from "./mood";

const WALK_SPEED = 3.2;
/** The screen is carried, and not thrown, to its other place. */
const GLIDE_SECONDS = 1.2;
/** Less than this can hardly be seen, so somebody new may stand somewhere else. */
const GONE = 0.02;

const isSameArea = (one: Rectangle, other: Rectangle): boolean =>
  one.x === other.x && one.y === other.y && one.width === other.width && one.height === other.height;

type Performer = NonNullable<StagePlaces["singer"]>;

/**
 * Between two ways of putting a song on stage nobody jumps: the singer walks,
 * the band makes room, and the screen is lowered from the ceiling or glides to
 * its other place.
 */
export class MovingPlaces {
  private singer: Performer | null = null;
  private band: { size: number } | null = null;
  private screen: Rectangle | null = null;
  private glide: { from: Rectangle; to: Rectangle; seconds: number } | null = null;
  private layout: Layout | null = null;

  /** Where everything is at this moment on the way to `target`. */
  follow(target: StagePlaces, mood: Pick<Mood, "singer" | "band" | "screen">, layout: Layout, deltaSeconds: number): StagePlaces {
    // The window itself changed: everything belongs where it is now.
    const isAtOnce = layout !== this.layout;
    this.layout = layout;
    const move = (from: number, to: number) => (isAtOnce ? to : approach(from, to, WALK_SPEED, deltaSeconds));

    if (target.singer) {
      const from = this.singer && mood.singer > GONE ? this.singer : target.singer;
      this.singer = { x: move(from.x, target.singer.x), size: move(from.size, target.singer.size) };
    } else if (mood.singer <= GONE) this.singer = null;

    if (target.band) {
      const from = this.band && mood.band > GONE ? this.band : target.band;
      this.band = { size: move(from.size, target.band.size) };
    } else if (mood.band <= GONE) this.band = null;

    if (target.screen) this.screen = this.glideTo(target.screen, isAtOnce || mood.screen <= GONE, deltaSeconds);
    else if (mood.screen <= GONE) this.screen = null;
    return { singer: this.singer, band: this.band, screen: this.screen };
  }

  private glideTo(target: Rectangle, isAtOnce: boolean, deltaSeconds: number): Rectangle {
    if (isAtOnce || !this.screen) this.glide = null;
    else if (!isSameArea(this.glide?.to ?? this.screen, target)) this.glide = { from: this.screen, to: target, seconds: 0 };
    if (!this.glide) return target;
    const { from } = this.glide;
    this.glide.seconds += deltaSeconds;
    const way = smooth(clamp(this.glide.seconds / GLIDE_SECONDS, 0, 1));
    if (way === 1) {
      this.glide = null;
      return target;
    }
    const between = (key: keyof Rectangle) => from[key] + (target[key] - from[key]) * way;
    return { x: between("x"), y: between("y"), width: between("width"), height: between("height") };
  }
}

/** How far above its place the screen still hangs. */
export const heightAbove = (screen: Rectangle, lowered: number): number =>
  (1 - smooth(lowered)) * (screen.y + screen.height * 1.1);

import type { Scene } from "@ohlalalune/contracts";

import type { Brush } from "@/stage/drawing/brush";
import type { StageTheme } from "@/stage/themes/theme";

import type { Layout, StagePlaces } from "./layout";
import type { Mood } from "./mood";

/** Everything a part of the room needs to draw itself once. */
export interface Frame {
  brush: Brush;
  layout: Layout;
  places: StagePlaces;
  scene: Scene;
  /** The material everything is drawn with. */
  theme: StageTheme;
  mood: Mood;
  /** Server time in seconds, so that everybody sees the same movement. */
  seconds: number;
  /** Seconds that stand still for people who asked for less motion. */
  drift: number;
  isMotionReduced: boolean;
  /** A picture that no other follows, so everything must be in it. */
  isStill: boolean;
}

/** Large times lose precision in `Math.sin`; an hour is long enough to repeat. */
const REPEAT_AFTER_SECONDS = 3600;

export function toSeconds(serverNow: number): number {
  return (serverNow / 1000) % REPEAT_AFTER_SECONDS;
}

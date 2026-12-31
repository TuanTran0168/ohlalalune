import { clamp } from "@/stage/drawing/numbers";

/** What a guest who falls asleep to the music can choose from. */
export const SLEEP_MINUTES = [15, 30, 60] as const;
export const MILLISECONDS_PER_MINUTE = 60_000;

/** Music that stops at once wakes people up. */
const FADE_MILLISECONDS = 30_000;

/** The part of the volume that is left, from 1 to 0. */
export function volumeBeforeSleep(sleepsAtMilliseconds: number | null, now: number): number {
  return sleepsAtMilliseconds === null ? 1 : clamp((sleepsAtMilliseconds - now) / FADE_MILLISECONDS, 0, 1);
}

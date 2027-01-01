import type { ListedSong } from "@/api/director";

export type SongMoment = "sung" | "on_stage" | "to_come";

/** Fewer songs ahead than this, and the list is asked for again. */
const ENOUGH_AHEAD = 2;

/**
 * Where a song is in the evening, told from when the segment on stage began. The
 * list needs no clock of its own, and changes in the same moment as the stage.
 */
export function momentOf(
  song: Pick<ListedSong, "startsAtMilliseconds" | "endsAtMilliseconds">,
  segmentStartsAt: number,
): SongMoment {
  if (song.endsAtMilliseconds <= segmentStartsAt) return "sung";
  return song.startsAtMilliseconds <= segmentStartsAt ? "on_stage" : "to_come";
}

/** An evening runs out of songs. Only a list that goes on is worth asking for again. */
export const isRunningOut = (songs: readonly ListedSong[], segmentStartsAt: number): boolean =>
  songs.filter((song) => momentOf(song, segmentStartsAt) === "to_come").length < ENOUGH_AHEAD;

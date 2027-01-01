import type { ShowSummary } from "@/api/director";

/** A short calendar is read faster than it is filtered. */
const WORTH_FILTERING_FROM = 4;

type Musical = Pick<ShowSummary, "genreKeys">;

/** The kinds of music to choose from, most common first. Empty when choosing would not help. */
export function genresToChoose(shows: readonly Musical[]): string[] {
  if (shows.length < WORTH_FILTERING_FROM) return [];
  const counts = new Map<string, number>();
  for (const { genreKeys } of shows) for (const key of genreKeys) counts.set(key, (counts.get(key) ?? 0) + 1);
  if (counts.size < 2) return [];
  return [...counts].sort(([, one], [, other]) => other - one).map(([key]) => key);
}

/**
 * Those that play this kind of music. The Director names the kind a room plays most
 * first, so a room full of ballads comes before one that has a single ballad.
 */
export function withGenre<Show extends Musical>(shows: readonly Show[], genreKey: string | null): Show[] {
  if (genreKey === null) return [...shows];
  const rankIn = ({ genreKeys }: Show) => genreKeys.indexOf(genreKey);
  return shows.filter((show) => rankIn(show) >= 0).sort((one, other) => rankIn(one) - rankIn(other));
}

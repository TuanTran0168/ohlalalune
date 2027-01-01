import type { ShowSummary } from "@/api/director";

/** A short calendar is read faster than it is filtered. */
const WORTH_FILTERING_FROM = 4;

type Musical = Pick<ShowSummary, "genreKeys">;

/** The kinds of music to choose from, most common first. Empty when choosing would not help. */
export function genresToChoose(shows: readonly Musical[]): string[] {
  if (shows.length < WORTH_FILTERING_FROM) return [];
  const counts = new Map<string, number>();
  for (const { genreKeys } of shows) for (const key of genreKeys) counts.set(key, (counts.get(key) ?? 0) + 1);
  // What everybody plays tells nothing apart.
  const telling = [...counts].filter(([, count]) => count < shows.length);
  return telling.sort(([, one], [, other]) => other - one).map(([key]) => key);
}

export const plays = ({ genreKeys }: Musical, genreKey: string | null): boolean =>
  genreKey === null || genreKeys.includes(genreKey);

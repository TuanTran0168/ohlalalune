import { MUSIC_PROVIDERS } from "@ohlalalune/contracts";

import type { LinkedTrack } from "@/api/director";
import { text } from "@/text/vi";

const words = text.guestSongs;
const SEARCH = "https://www.youtube.com/results?";

export const nameOfProvider = (provider: string): string => MUSIC_PROVIDERS.find(({ key }) => key === provider)?.name ?? provider;

/** A place that does not let a room listen together still tells which song it is. */
export function Elsewhere({ track }: { track: LinkedTrack }) {
  const reasons: Record<string, unknown> = words.notPlayable;
  const reason = reasons[track.provider];
  const search = new URLSearchParams({ search_query: [track.title, track.artist].filter(Boolean).join(" ") });
  return (
    <>
      <p>{typeof reason === "string" ? reason : words.notPlayable.other(nameOfProvider(track.provider))}</p>
      <a href={`${SEARCH}${search}`} target="_blank" rel="noopener noreferrer">
        {words.searchElsewhere}
      </a>
      <p>{words.thenPaste}</p>
    </>
  );
}

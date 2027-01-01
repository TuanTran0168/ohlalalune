import type { LinkedTrack } from "@/api/director";
import { text } from "@/text/vi";

const words = text.guestSongs;
const SEARCH = "https://www.youtube.com/results?";

/** A place that does not let a room listen together still tells which song it is. */
export function Elsewhere({ track }: { track: LinkedTrack }) {
  const search = new URLSearchParams({ search_query: [track.title, track.artist].filter(Boolean).join(" ") });
  return (
    <>
      <p>{words.notPlayable}</p>
      <a href={`${SEARCH}${search}`} target="_blank" rel="noopener noreferrer">
        {words.searchElsewhere}
      </a>
      <p>{words.thenPaste}</p>
    </>
  );
}

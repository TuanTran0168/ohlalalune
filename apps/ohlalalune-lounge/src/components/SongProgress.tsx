import type { CueSegment } from "@ohlalalune/contracts";
import { useState } from "react";

/** How much of the song is over. The browser moves the line; nothing is counted. */
export function SongProgress({ segment, serverNow }: { segment: CueSegment; serverNow(): number }) {
  const { endsAtMilliseconds: endsAt, startsAtMilliseconds: startsAt } = segment;
  const [elapsed] = useState(() => serverNow() - startsAt);
  if (endsAt === undefined) return null;
  return (
    <span className="songProgress" aria-hidden="true">
      <span style={{ animationDuration: `${endsAt - startsAt}ms`, animationDelay: `${-elapsed}ms` }} />
    </span>
  );
}

import type { StageCue } from "@ohlalalune/contracts";
import { useEffect, useState } from "react";

import { director, type SetList } from "@/api/director";
import { isRunningOut } from "@/live/setList";

/**
 * The songs around this moment. It is asked for when the panel opens, with every
 * revision of the show, and once per song when a music room is near the end of
 * the list. It is not asked for with every song: a whole room would ask at once.
 */
export function useSetList(showId: string, cue: StageCue | null, segmentStartsAt: number, isEndless: boolean) {
  const [setList, setSetList] = useState<SetList | null>(null);
  const [isUnavailable, setIsUnavailable] = useState(false);
  const revision = cue?.order[0];
  const wanted = isEndless && setList !== null && isRunningOut(setList.songs, segmentStartsAt) ? segmentStartsAt : 0;
  useEffect(() => {
    if (revision === undefined) return;
    let isGone = false;
    director.readSetList(showId, revision).then(
      (found) => {
        if (isGone) return;
        setSetList(found);
        setIsUnavailable(false);
      },
      () => !isGone && setIsUnavailable(true),
    );
    return () => {
      isGone = true;
    };
  }, [showId, revision, wanted]);
  return { setList, isUnavailable };
}

import type { CueSegment } from "@ohlalalune/contracts";
import { useLayoutEffect, useRef } from "react";

import type { ListedSong, PartOfToday } from "@/api/director";
import { SongProgress } from "@/components/common/SongProgress";
import { useStore } from "@/components/common/useStore";
import { momentOf } from "@/live/setList";
import type { Visit } from "@/live/visit";
import { formatTime, nameOfGenre } from "@/text/format";
import { text } from "@/text/vi";

import { Icon } from "@/components/common/Icon";
import { useSetList } from "./useSetList";

const words = text.setList;

interface SetListPanelProps {
  visit: Visit;
  /** Of what is on stage now. */
  segment: CueSegment;
  /** A room that never closes goes round and round. */
  isEndless: boolean;
  liked: ReadonlyMap<string, string>;
  onLike(performanceId: string, title: string): void;
  /** Missing in a room that takes no requests. */
  onRequest?: (() => void) | undefined;
}

/** What was sung, what is sung and what comes, in one line of time. */
export function SetListPanel({ isEndless, liked, onLike, onRequest, segment, visit }: SetListPanelProps) {
  const { cue } = useStore(visit.store);
  const { isUnavailable, setList } = useSetList(visit.showId, cue, segment.startsAtMilliseconds, isEndless);
  // Opens at the song on stage: what is above it was heard already.
  const list = useRef<HTMLOListElement>(null);
  const hasSongs = setList !== null;
  useLayoutEffect(() => {
    const panel = list.current?.closest(".dock");
    const line = list.current?.querySelector(":scope > :not([data-moment='sung'])")?.previousElementSibling;
    if (list.current && panel && line) panel.scrollTop = topOf(line) - topOf(list.current);
  }, [hasSongs]);

  if (!setList) return <p role="status">{isUnavailable ? words.unavailable : words.loading}</p>;
  if (setList.songs.length === 0) return <p>{words.none}</p>;
  return (
    <>
      <ol className="setList" ref={list}>
        {setList.songs.map((listed) => (
          <SongLine
            key={listed.startsAtMilliseconds}
            listed={listed}
            segment={segment}
            serverNow={visit.serverNow}
            liked={liked}
            onLike={onLike}
            onRequest={onRequest}
          />
        ))}
      </ol>
      <Today parts={setList.dayParts} />
    </>
  );
}

const topOf = (element: Element) => element.getBoundingClientRect().top;

interface SongLineProps extends Omit<SetListPanelProps, "visit" | "isEndless"> {
  listed: ListedSong;
  serverNow(): number;
}

function SongLine({ liked, listed, onLike, onRequest, segment, serverNow }: SongLineProps) {
  const moment = momentOf(listed, segment.startsAtMilliseconds);
  const { artist, genreKey, isOpenToRequests, performanceId, startsAtMilliseconds, title = "" } = listed;
  const isLiked = performanceId !== undefined && liked.has(performanceId);
  return (
    <li data-moment={moment} aria-current={moment === "on_stage" ? "true" : undefined}>
      <span className="hour">{moment === "on_stage" ? words.now : formatTime(startsAtMilliseconds)}</span>
      <div>
        <strong>{isOpenToRequests ? words.openSlot : title}</strong>
        <small>{isOpenToRequests ? words.openSlotHint : [artist, nameOfGenre(genreKey)].filter(Boolean).join(" · ")}</small>
        {moment === "on_stage" && segment.kind === "song" && <SongProgress segment={segment} serverNow={serverNow} />}
      </div>
      {isOpenToRequests && onRequest && (
        <button type="button" onClick={onRequest}>
          {words.request}
        </button>
      )}
      {performanceId !== undefined && (
        <button
          type="button"
          className="heart"
          aria-pressed={isLiked}
          aria-label={words.like(title)}
          onClick={() => onLike(performanceId, title)}
        >
          <Icon name="favourite" />
        </button>
      )}
    </li>
  );
}

/** What this room plays until the same hour tomorrow, by the clock of the guest. */
function Today({ parts }: { parts: PartOfToday[] }) {
  if (parts.length === 0) return null;
  return (
    <section aria-label={words.today}>
      <h3>{words.today}</h3>
      <ol className="today">
        {parts.map(({ startsAtMilliseconds, theme }, index) => (
          <li key={startsAtMilliseconds} aria-current={index === 0 ? "time" : undefined}>
            <span>{index === 0 ? words.thisHour : formatTime(startsAtMilliseconds)}</span>
            {theme}
          </li>
        ))}
      </ol>
    </section>
  );
}

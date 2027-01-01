import type { CueSegment } from "@ohlalalune/contracts";
import { useState } from "react";

import type { QueuedSong, RoomSong } from "@/api/director";
import { useStore } from "@/components/common/useStore";
import { momentOf } from "@/live/setList";
import type { Visit } from "@/live/visit";
import { formatLength, formatTime, isNameLike } from "@/text/format";
import { text } from "@/text/vi";

import { GuestLink } from "./GuestLink";
import { useGuestSongs } from "./useGuestSongs";

const words = text.guestSongs;
type Tab = keyof typeof words.tabs;
const TABS: readonly Tab[] = ["room", "link"];
/** A shorter list is read faster than searched. */
const WORTH_SEARCHING = 8;

interface GuestSongsPanelProps {
  visit: Visit;
  /** Of what is on stage now. */
  segment: CueSegment;
}

/** In a room that never closes, a guest decides what comes next. */
export function GuestSongsPanel({ segment, visit }: GuestSongsPanelProps) {
  const { cue } = useStore(visit.store);
  const { ask, book, isBusy, isUnavailable, problem, takeBack } = useGuestSongs(visit.showId, cue?.order[0]);
  const [tab, setTab] = useState<Tab>("room");
  if (!book) return <p role="status">{isUnavailable ? words.unavailable : words.loading}</p>;

  const ahead = book.queue.filter((song) => momentOf(song, segment.startsAtMilliseconds) !== "sung");
  const waiting = ahead.filter((song) => momentOf(song, segment.startsAtMilliseconds) === "to_come");
  const isWaiting = waiting.some(({ isMine }) => isMine);
  const isFull = waiting.length >= book.maximumWaiting;
  const canAsk = !isWaiting && !isFull && !isBusy;
  return (
    <div className="guestSongs">
      <p>{book.takesGuestSongs ? words.intro : words.closed}</p>
      <Queue songs={ahead} segment={segment} isBusy={isBusy} onTakeBack={(requestId) => void takeBack(requestId)} />
      {problem && <p role="alert">{problem}</p>}
      {book.takesGuestSongs && isWaiting && <p role="status">{words.isWaiting}</p>}
      {book.takesGuestSongs && !isWaiting && isFull && <p role="status">{words.isFull(book.maximumWaiting)}</p>}
      {book.takesGuestSongs && !isWaiting && !isFull && (
        <>
          {book.takesLinks && (
            <div className="tabs" role="tablist">
              {TABS.map((name) => (
                <button key={name} type="button" role="tab" aria-selected={tab === name} onClick={() => setTab(name)}>
                  {words.tabs[name]}
                </button>
              ))}
            </div>
          )}
          {book.takesLinks && tab === "link" ? (
            <GuestLink showId={visit.showId} canAsk={canAsk} onAsk={(song) => void ask(song)} />
          ) : (
            <RoomSongs songs={book.songs} canAsk={canAsk} onAsk={(performanceId) => void ask({ performanceId })} />
          )}
        </>
      )}
    </div>
  );
}

interface QueueProps {
  songs: readonly QueuedSong[];
  segment: CueSegment;
  isBusy: boolean;
  onTakeBack(requestId: string): void;
}

function Queue({ isBusy, onTakeBack, segment, songs }: QueueProps) {
  if (songs.length === 0) return null;
  return (
    <section aria-label={words.queue}>
      <h3>{words.queue}</h3>
      <ol className="songs">
        {songs.map(({ artist, isMine, requestId, startsAtMilliseconds, title, ...song }) => {
          const isOnStage = momentOf({ startsAtMilliseconds, ...song }, segment.startsAtMilliseconds) === "on_stage";
          return (
            <li key={requestId} aria-current={isOnStage ? "true" : undefined}>
              <div>
                <strong>{title}</strong>
                <small>{[isOnStage ? words.onStage : formatTime(startsAtMilliseconds), artist].join(" · ")}</small>
                {isMine && <span className="tag">{words.yours}</span>}
              </div>
              {isMine && !isOnStage && (
                <button type="button" disabled={isBusy} onClick={() => onTakeBack(requestId)}>
                  {words.takeBack}
                </button>
              )}
            </li>
          );
        })}
      </ol>
    </section>
  );
}

interface RoomSongsProps {
  songs: readonly RoomSong[];
  canAsk: boolean;
  onAsk(performanceId: string): void;
}

function RoomSongs({ songs, ...asking }: RoomSongsProps) {
  const [search, setSearch] = useState("");
  const found = songs.filter(({ artist, title }) => isNameLike(`${title} ${artist}`, search));
  return (
    <>
      {songs.length >= WORTH_SEARCHING && (
        <label className="field">
          {words.search}
          <input type="search" value={search} onChange={(event) => setSearch(event.target.value)} />
        </label>
      )}
      {found.length === 0 && <p>{words.nothingFound}</p>}
      <SongChoice songs={found} {...asking} />
    </>
  );
}

export function SongChoice({ canAsk, onAsk, songs }: RoomSongsProps) {
  return (
    <ul className="songs">
      {songs.map(({ artist, durationMilliseconds, performanceId, title }) => (
        <li key={performanceId}>
          <div>
            <strong>{title}</strong>
            <small>{[artist, formatLength(durationMilliseconds)].join(" · ")}</small>
          </div>
          <button type="button" disabled={!canAsk} aria-label={words.askFor(title)} onClick={() => onAsk(performanceId)}>
            {words.ask}
          </button>
        </li>
      ))}
    </ul>
  );
}

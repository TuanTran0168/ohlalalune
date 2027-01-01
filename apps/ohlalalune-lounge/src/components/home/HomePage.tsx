"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";

import { director, type ShowSummary } from "@/api/director";
import { useSeason } from "@/components/common/useSeason";
import { genresToChoose, withGenre } from "@/live/genreFilter";
import { text } from "@/text/vi";

import { GenreFilter } from "./GenreFilter";
import { OpenWindow } from "./OpenWindow";
import { ShowCard } from "./ShowCard";
import { FoundSongs, isSearching, SearchBox } from "./SongSearch";

const REFRESH_EVERY = 60_000;

export function HomePage() {
  const [calendar, setCalendar] = useState<Calendar | null>(null);
  const [tickets, setTickets] = useState<ShowSummary[]>([]);
  const [wishedIds, setWishedIds] = useState<ReadonlySet<string>>(new Set());
  const [wantedGenre, setWantedGenre] = useState<string | null>(null);
  const [typed, setTyped] = useState("");
  const searchBox = useRef<HTMLInputElement>(null);
  const [pageCount, setPageCount] = useState(1);
  const [isUnavailable, setIsUnavailable] = useState(false);

  useEffect(() => {
    let isGone = false;
    const ask = () => {
      director.listTickets().then(
        ({ shows }) => !isGone && setTickets(shows),
        () => {},
      );
      director.listShowWishes().then(
        ({ wishes }) => !isGone && setWishedIds(new Set(wishes.map((wish) => wish.showId))),
        () => {},
      );
      return readCalendar(pageCount).then(
        (found) => {
          if (isGone) return;
          setCalendar(found);
          setIsUnavailable(false);
        },
        () => !isGone && setIsUnavailable(true),
      );
    };
    void ask();
    const timer = setInterval(ask, REFRESH_EVERY);
    return () => {
      isGone = true;
      clearInterval(timer);
    };
  }, [pageCount]);

  const isLooking = isSearching(typed);
  // On a phone the keyboard takes half of the window, and the songs need the other half.
  useEffect(() => {
    if (isLooking) searchBox.current?.scrollIntoView({ block: "start" });
  }, [isLooking]);

  const seasonKey = useSeason();
  const shows = calendar?.shows;
  const heldIds = new Set(tickets.map((show) => show.showId));
  const allEvenings = shows?.filter((show) => show.mode === "once" && !heldIds.has(show.showId)) ?? [];
  const openRooms = shows?.filter((show) => show.mode === "loop") ?? [];
  // Whoever comes to the street hears the first room, and finds the others below.
  const [shownRoom, ...otherRooms] = openRooms;
  const genreKeys = genresToChoose([...openRooms, ...allEvenings]);
  // The last show with that music may have ended.
  const genre = wantedGenre !== null && genreKeys.includes(wantedGenre) ? wantedGenre : null;
  // Whoever looks for one kind of music wants every room that has it, also the one in the window.
  const rooms = genre === null ? otherRooms : withGenre(openRooms, genre);
  const evenings = withGenre(allEvenings, genre);
  return (
    <>
      <header className="openWindow" data-is-empty={calendar !== null && !shownRoom}>
        <div className="windowTop">
          <div>
            <h1 className="withLogo">{text.siteName}</h1>
            <p>{seasonKey ? text.home.greetings[seasonKey] : text.tagline}</p>
          </div>
        </div>
        {shownRoom && <OpenWindow key={shownRoom.showId} show={shownRoom} />}
      </header>
      <main className="page home">
        {!shows && <p role="status">{isUnavailable ? text.home.unavailable : text.home.loading}</p>}
        {shows && <SearchBox ref={searchBox} typed={typed} onType={setTyped} />}
        {isLooking && <FoundSongs typed={typed} />}
        {shows && !isLooking && (
          <>
            {tickets.length > 0 && (
              <section>
                <h2>{text.home.yourTickets}</h2>
                <div className="shows">
                  {tickets.map((show) => (
                    <ShowCard key={show.showId} show={show} hasTicket />
                  ))}
                </div>
              </section>
            )}
            <GenreFilter genreKeys={genreKeys} chosen={genre} onChoose={setWantedGenre} />
            {/* What can be heard now comes before what is still to come. */}
            {rooms.length > 0 && (
              <section>
                <h2>{text.home.alwaysOpen}</h2>
                <div className="shows">
                  {rooms.map((show) => (
                    <ShowCard key={show.showId} show={show} />
                  ))}
                </div>
              </section>
            )}
            <section>
              <h2>{text.home.upcoming}</h2>
              {evenings.length === 0 && <p>{genre === null ? text.home.empty : text.home.noneOfGenre}</p>}
              <div className="shows">
                {evenings.map((show) => (
                  <ShowCard
                    key={show.showId}
                    show={show}
                    isWished={wishedIds.has(show.showId)}
                    onWish={(isWished) => setWishedIds(withOrWithout(wishedIds, show.showId, isWished))}
                  />
                ))}
              </div>
              {calendar.hasMore && (
                <button type="button" className="button" onClick={() => setPageCount(pageCount + 1)}>
                  {text.home.more}
                </button>
              )}
            </section>
          </>
        )}
        <footer className="pageFooter">
          <Link href="/backstage">{text.home.backstage}</Link>
          <Link href="/privacy">{text.home.privacy}</Link>
          <p>{text.home.madeBy}</p>
        </footer>
      </main>
    </>
  );
}

interface Calendar {
  shows: ShowSummary[];
  hasMore: boolean;
}

/** Reads the pages one after the other, because each one tells where the next begins. */
async function readCalendar(pageCount: number): Promise<Calendar> {
  const shows: ShowSummary[] = [];
  let nextPage: string | undefined;
  for (let page = 0; page < pageCount && (page === 0 || nextPage); page += 1) {
    const answer = await director.listShows(nextPage);
    shows.push(...answer.shows);
    nextPage = answer.nextPage;
  }
  return { shows, hasMore: nextPage !== undefined };
}

function withOrWithout(ids: ReadonlySet<string>, id: string, isIn: boolean): ReadonlySet<string> {
  const changed = new Set(ids);
  if (isIn) changed.add(id);
  else changed.delete(id);
  return changed;
}

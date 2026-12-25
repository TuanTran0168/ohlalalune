"use client";

import Link from "next/link";
import { useEffect, useState } from "react";

import { director, type ShowSummary } from "@/api/director";
import { SceneryPicture } from "@/components/SceneryPicture";
import { nameOfScenery } from "@/sceneries";
import { formatDate, formatTime, formatTimeZone } from "@/text/format";
import { text } from "@/text/vi";

const REFRESH_EVERY = 60_000;
const SHOWN_SONGS = 6;

export function HomePage() {
  const [calendar, setCalendar] = useState<Calendar | null>(null);
  const [tickets, setTickets] = useState<ShowSummary[]>([]);
  const [pageCount, setPageCount] = useState(1);
  const [isUnavailable, setIsUnavailable] = useState(false);

  useEffect(() => {
    let isGone = false;
    const ask = () => {
      // Someone who was never here has no tickets and is told so with an error.
      director.listTickets().then(
        ({ shows }) => !isGone && setTickets(shows),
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

  const shows = calendar?.shows;
  const heldIds = new Set(tickets.map((show) => show.showId));
  const evenings = shows?.filter((show) => show.mode === "once" && !heldIds.has(show.showId)) ?? [];
  const openRooms = shows?.filter((show) => show.mode === "loop") ?? [];
  return (
    <main className="page">
      <header className="pageHeader">
        <h1>{text.siteName}</h1>
        <p>{text.tagline}</p>
      </header>
      {!shows && <p role="status">{isUnavailable ? text.home.unavailable : text.home.loading}</p>}
      {shows && (
        <>
          {tickets.length > 0 && (
            <section>
              <h2>{text.home.yourTickets}</h2>
              {tickets.map((show) => (
                <ShowCard key={show.showId} show={show} hasTicket />
              ))}
            </section>
          )}
          {/* What can be heard now comes before what is still to come. */}
          {openRooms.length > 0 && (
            <section>
              <h2>{text.home.alwaysOpen}</h2>
              {openRooms.map((show) => (
                <ShowCard key={show.showId} show={show} />
              ))}
            </section>
          )}
          <section>
            <h2>{text.home.upcoming}</h2>
            {evenings.length === 0 && <p>{text.home.empty}</p>}
            {evenings.map((show) => (
              <ShowCard key={show.showId} show={show} />
            ))}
            {calendar.hasMore && (
              <button type="button" className="button" onClick={() => setPageCount(pageCount + 1)}>
                {text.home.more}
              </button>
            )}
          </section>
        </>
      )}
      <footer className="pageFooter">
        <Link href="/wallet">{text.wallet.title}</Link>
        <Link href="/ticket-stubs">{text.home.ticketStubs}</Link>
        <Link href="/backstage">{text.home.backstage}</Link>
        <Link href="/privacy">{text.home.privacy}</Link>
      </footer>
    </main>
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

function ShowCard({ hasTicket = false, show }: { show: ShowSummary; hasTicket?: boolean }) {
  const isEvening = show.mode === "once";
  const hiddenSongs = show.songTitles.length - SHOWN_SONGS;
  return (
    <article className="showCard">
      <SceneryPicture sceneryKey={show.sceneryKey} accentColor={show.accentColor} />
      <div className="showDetails">
        <h3>{show.title}</h3>
        <p>
          {nameOfScenery(show.sceneryKey)}
          {isEvening && (
            <>
              <br />
              {formatDate(show.startsAtMilliseconds)}, {formatTime(show.startsAtMilliseconds)} ({formatTimeZone()})
            </>
          )}
        </p>
        {show.currentSongTitle && <p className="tag">{text.home.playing(show.currentSongTitle)}</p>}
        <p className="songTitles">
          {show.songTitles.slice(0, SHOWN_SONGS).join(" · ")}
          {hiddenSongs > 0 && ` ${text.home.moreSongs(hiddenSongs)}`}
        </p>
        {!hasTicket && show.ticketsRemaining !== undefined && <p className="tag">{text.home.remaining(show.ticketsRemaining)}</p>}
        <div className="choices">
          <Link className="button primary" href={`/shows/${show.showId}`}>
            {callToAction(show, hasTicket)}
          </Link>
          {isEvening && (
            <a className="button" href={director.calendarUrl(show.showId)}>
              {text.home.addToCalendar}
            </a>
          )}
        </div>
      </div>
    </article>
  );
}

function callToAction(show: ShowSummary, hasTicket: boolean): string {
  if (hasTicket) return text.home.haveTicket;
  return show.ticketPricePoints === undefined ? text.home.enter : text.home.buy(show.ticketPricePoints);
}

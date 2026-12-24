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
  const [shows, setShows] = useState<ShowSummary[] | null>(null);
  const [isUnavailable, setIsUnavailable] = useState(false);

  useEffect(() => {
    const ask = () =>
      director
        .listShows()
        .then((answer) => {
          setShows(answer.shows);
          setIsUnavailable(false);
        })
        .catch(() => setIsUnavailable(true));
    void ask();
    const timer = setInterval(ask, REFRESH_EVERY);
    return () => clearInterval(timer);
  }, []);

  const evenings = shows?.filter((show) => show.mode === "once") ?? [];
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
          <section>
            <h2>{text.home.upcoming}</h2>
            {evenings.length === 0 && <p>{text.home.empty}</p>}
            {evenings.map((show) => (
              <ShowCard key={show.showId} show={show} />
            ))}
          </section>
          {openRooms.length > 0 && (
            <section>
              <h2>{text.home.alwaysOpen}</h2>
              {openRooms.map((show) => (
                <ShowCard key={show.showId} show={show} />
              ))}
            </section>
          )}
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

function ShowCard({ show }: { show: ShowSummary }) {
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
        {show.ticketsRemaining !== undefined && <p className="tag">{text.home.remaining(show.ticketsRemaining)}</p>}
        <div className="choices">
          <Link className="button primary" href={`/shows/${show.showId}`}>
            {show.ticketPricePoints === undefined ? text.home.enter : text.home.buy(show.ticketPricePoints)}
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

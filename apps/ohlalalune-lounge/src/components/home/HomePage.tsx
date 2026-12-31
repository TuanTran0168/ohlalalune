"use client";

import Link from "next/link";
import { useEffect, useState } from "react";

import { director, type ShowSummary, type ShowWish } from "@/api/director";
import { PlacePoster } from "@/components/common/PlacePoster";
import { useSeason } from "@/components/common/useSeason";
import { WishButton } from "@/components/common/WishButton";
import { countUnseen } from "@/live/noticeBoard";
import { isOpen } from "@/live/otherRooms";
import { nameOfScenery } from "@/stage/sceneries";
import { formatDate, formatTime, formatTimeZone } from "@/text/format";
import { text } from "@/text/vi";

import { OpenWindow } from "./OpenWindow";
import { ThemesToday } from "./ThemesToday";

const REFRESH_EVERY = 60_000;
const SHOWN_SONGS = 6;

export function HomePage() {
  const [calendar, setCalendar] = useState<Calendar | null>(null);
  const [tickets, setTickets] = useState<ShowSummary[]>([]);
  const [wishedIds, setWishedIds] = useState<ReadonlySet<string>>(new Set());
  const [unseen, setUnseen] = useState(0);
  const [pageCount, setPageCount] = useState(1);
  const [isUnavailable, setIsUnavailable] = useState(false);

  useEffect(() => {
    let isGone = false;
    const ask = () => {
      director.listTickets().then(
        ({ shows }) => !isGone && setTickets(shows),
        () => {},
      );
      director.listNotices().then(
        ({ notices }) => !isGone && setUnseen(countUnseen(notices)),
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

  const seasonKey = useSeason();
  const shows = calendar?.shows;
  const heldIds = new Set(tickets.map((show) => show.showId));
  const evenings = shows?.filter((show) => show.mode === "once" && !heldIds.has(show.showId)) ?? [];
  const openRooms = shows?.filter((show) => show.mode === "loop") ?? [];
  // Whoever comes to the street hears the first room, and finds the others below.
  const [shownRoom, ...otherRooms] = openRooms;
  return (
    <>
      <header className="openWindow" data-is-empty={calendar !== null && !shownRoom}>
        <div className="windowTop">
          <div>
            <h1>{text.siteName}</h1>
            <p>{seasonKey ? text.home.greetings[seasonKey] : text.tagline}</p>
          </div>
          <Link className="button" href="/notices">
            {text.notices.link(unseen)}
          </Link>
        </div>
        {shownRoom && <OpenWindow key={shownRoom.showId} show={shownRoom} />}
      </header>
      <main className="page home">
        {!shows && <p role="status">{isUnavailable ? text.home.unavailable : text.home.loading}</p>}
        {shows && (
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
            {/* What can be heard now comes before what is still to come. */}
            {otherRooms.length > 0 && (
              <section>
                <h2>{text.home.alwaysOpen}</h2>
                <div className="shows">
                  {otherRooms.map((show) => (
                    <ShowCard key={show.showId} show={show} />
                  ))}
                </div>
              </section>
            )}
            <section>
              <h2>{text.home.upcoming}</h2>
              {evenings.length === 0 && <p>{text.home.empty}</p>}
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
          <Link href="/wallet">{text.wallet.title}</Link>
          <Link href="/favourite-songs">{text.favourites.title}</Link>
          <Link href="/ticket-stubs">{text.home.ticketStubs}</Link>
          <Link href="/backstage">{text.home.backstage}</Link>
          <Link href="/privacy">{text.home.privacy}</Link>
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

interface ShowCardProps {
  show: ShowSummary;
  hasTicket?: boolean;
  isWished?: boolean;
  /** Missing where there is nothing to be told about. */
  onWish?(isWished: boolean): void;
}

function ShowCard({ hasTicket = false, isWished = false, onWish, show }: ShowCardProps) {
  const wish = wishFor(show);
  const isEvening = show.mode === "once";
  const seasonKey = useSeason(isEvening ? show.startsAtMilliseconds : undefined);
  const hiddenSongs = show.songTitles.length - SHOWN_SONGS;
  return (
    <article className="showCard">
      <PlacePoster sceneryKey={show.sceneryKey} accentColor={show.accentColor} seasonKey={seasonKey} />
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
        <ThemesToday parts={show.dayParts} />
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
          {onWish && wish && <WishButton showId={show.showId} wish={wish} isWished={isWished} onChange={onWish} />}
        </div>
      </div>
    </article>
  );
}

/** A free evening can be forgotten, and a sold out one can get a place again. */
function wishFor(show: ShowSummary): ShowWish | null {
  if (show.ticketPricePoints === undefined) return isOpen(show, Date.now()) ? null : "reminder";
  return show.ticketsRemaining === 0 ? "place" : null;
}

function callToAction(show: ShowSummary, hasTicket: boolean): string {
  if (hasTicket) return text.home.haveTicket;
  if (show.ticketsRemaining === 0) return text.home.desk;
  return show.ticketPricePoints === undefined ? text.home.enter : text.home.buy(show.ticketPricePoints);
}

import Link from "next/link";

import { director, type ShowSummary, type ShowWish } from "@/api/director";
import { PlacePoster } from "@/components/common/PlacePoster";
import { useSeason } from "@/components/common/useSeason";
import { useHouseTheme } from "@/components/common/useTheme";
import { WishButton } from "@/components/common/WishButton";
import { isOpen } from "@/live/otherRooms";
import { nameOfScenery } from "@/stage/sceneries/names";
import { formatDate, formatTime, formatTimeZone, nameOfGenre } from "@/text/format";
import { text } from "@/text/vi";

import { ThemesToday } from "./ThemesToday";

/** A room by the hour plays nearly every kind of music, and a card has one line for them. */
const SHOWN_GENRES = 3;

interface ShowCardProps {
  show: ShowSummary;
  hasTicket?: boolean;
  isWished?: boolean;
  /** Missing where there is nothing to be told about. */
  onWish?(isWished: boolean): void;
}

/** One room or evening. Pressing the card anywhere is pressing its main button. */
export function ShowCard({ hasTicket = false, isWished = false, onWish, show }: ShowCardProps) {
  const wish = wishFor(show);
  const isEvening = show.mode === "once";
  const seasonKey = useSeason(isEvening ? show.startsAtMilliseconds : undefined);
  const themeKey = useHouseTheme();
  return (
    <article className="showCard">
      <PlacePoster sceneryKey={show.sceneryKey} accentColor={show.accentColor} seasonKey={seasonKey} themeKey={themeKey} />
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
        <ThemesToday parts={show.dayParts} />
        {show.currentSongTitle && <p className="tag">{text.home.playing(show.currentSongTitle)}</p>}
        {show.genreKeys.length > 0 && (
          <p className="genresOfShow">{show.genreKeys.slice(0, SHOWN_GENRES).map(nameOfGenre).join(" · ")}</p>
        )}
        {!hasTicket && show.ticketsRemaining !== undefined && <p className="tag">{text.home.remaining(show.ticketsRemaining)}</p>}
      </div>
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

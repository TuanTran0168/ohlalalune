import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";

import { director, type PartOfToday, type ShowSummary } from "@/api/director";
import { findOtherRooms, isOpen, type OtherRooms } from "@/live/otherRooms";
import { walkOverTo } from "@/live/walkOver";
import { formatDate, formatTime } from "@/text/format";
import { text } from "@/text/vi";

const REFRESH_EVERY = 30_000;

interface RoomsPanelProps {
  showId: string;
  serverNow(): number;
}

/** The other doors in the hallway. */
export function RoomsPanel({ serverNow, showId }: RoomsPanelProps) {
  const router = useRouter();
  const [rooms, setRooms] = useState<(OtherRooms & { now: number }) | null>(null);
  const [isUnavailable, setIsUnavailable] = useState(false);

  useEffect(() => {
    const ask = () => {
      const now = serverNow();
      return findOtherRooms(director, showId, now)
        .then((found) => {
          setRooms({ ...found, now });
          setIsUnavailable(false);
        })
        .catch(() => setIsUnavailable(true));
    };
    void ask();
    const timer = setInterval(ask, REFRESH_EVERY);
    return () => clearInterval(timer);
  }, [serverNow, showId]);

  if (!rooms) return <p role="status">{isUnavailable ? text.rooms.unavailable : text.rooms.loading}</p>;
  const go = (show: ShowSummary) => {
    walkOverTo(show.showId);
    router.push(`/shows/${show.showId}`);
  };
  const lists = [
    [text.rooms.yourTickets, rooms.tickets],
    [text.rooms.open, rooms.open],
  ] as const;
  return (
    <>
      <Today parts={rooms.here?.dayParts ?? []} />
      <p>{rooms.tickets.length + rooms.open.length === 0 ? text.rooms.none : text.rooms.keepsSeat}</p>
      {lists.map(
        ([title, shows]) =>
          shows.length > 0 && (
            <section key={title}>
              <h3>{title}</h3>
              <ul className="rooms">
                {shows.map((show) => (
                  <li key={show.showId}>
                    <div>
                      <strong>{show.title}</strong>
                      <small>{describe(show, rooms.now)}</small>
                    </div>
                    {isOpen(show, rooms.now) && (
                      <button type="button" aria-label={text.rooms.goTo(show.title)} onClick={() => go(show)}>
                        {text.rooms.go}
                      </button>
                    )}
                  </li>
                ))}
              </ul>
            </section>
          ),
      )}
    </>
  );
}

/** What this room plays until the same hour tomorrow, by the clock of the guest. */
function Today({ parts }: { parts: PartOfToday[] }) {
  if (parts.length === 0) return null;
  return (
    <section>
      <h3>{text.rooms.today}</h3>
      <ol className="today">
        {parts.map(({ startsAtMilliseconds, theme }, index) => (
          <li key={startsAtMilliseconds} aria-current={index === 0 ? "time" : undefined}>
            <span>{index === 0 ? text.rooms.now : formatTime(startsAtMilliseconds)}</span>
            {theme}
          </li>
        ))}
      </ol>
    </section>
  );
}

function describe(show: ShowSummary, now: number): string {
  if (show.currentSongTitle) {
    return [show.dayParts?.[0]?.theme, text.home.playing(show.currentSongTitle)].filter(Boolean).join(". ");
  }
  if (show.mode === "loop") return text.ticket.alwaysOpen;
  if (!isOpen(show, now)) {
    return `${formatDate(show.doorsOpenAtMilliseconds)}. ${text.ticket.doorsOpenAt(formatTime(show.doorsOpenAtMilliseconds))}`;
  }
  return show.startsAtMilliseconds > now ? text.ticket.startsAt(formatTime(show.startsAtMilliseconds)) : text.ticket.playing;
}

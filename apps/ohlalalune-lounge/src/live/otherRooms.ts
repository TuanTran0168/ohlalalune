import type { ShowSummary } from "@/api/director";

export interface OtherRooms {
  tickets: ShowSummary[];
  open: ShowSummary[];
  /** Where the guest is now. Missing when the calendar does not list it. */
  here?: ShowSummary;
}

interface Calendar {
  listShows(): Promise<{ shows: ShowSummary[] }>;
  listTickets(): Promise<{ shows: ShowSummary[] }>;
}

const isFree = (show: ShowSummary) => show.ticketPricePoints === undefined;
export const isOpen = (show: ShowSummary, now: number) => show.mode === "loop" || show.doorsOpenAtMilliseconds <= now;

/** Where this guest can go from here: what they have a ticket for, and what is open to everybody now. */
export async function findOtherRooms(calendar: Calendar, showId: string, now: number): Promise<OtherRooms> {
  const [calendarPage, held] = await Promise.all([calendar.listShows(), calendar.listTickets()]);
  const isElsewhere = (show: ShowSummary) => show.showId !== showId;
  const heldIds = new Set(held.shows.map((show) => show.showId));
  return {
    here: calendarPage.shows.find((show) => !isElsewhere(show)),
    tickets: held.shows.filter(isElsewhere),
    open: calendarPage.shows.filter(
      (show) => isElsewhere(show) && !heldIds.has(show.showId) && isFree(show) && isOpen(show, now),
    ),
  };
}

"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";

import { director, RefusedError, type ShowSummary, type Table } from "@/api/director";
import { segmentAt } from "@/live/cue";
import { askUntil } from "@/live/polling";
import { Visit } from "@/live/visit";
import { VoiceCall } from "@/live/voiceCall";
import { TicketCounter } from "@/live/ticketCounter";
import { Wallet } from "@/live/wallet";
import { Room } from "@/room/room";
import { nameOfScenery } from "@/sceneries";
import { explain } from "@/text/format";
import { text } from "@/text/vi";

import { rememberName } from "./guestName";
import { remember } from "./remembered";
import { RoomInterior } from "./RoomInterior";
import { inviteKey } from "./TablePanel";
import { Ticket, type TicketDetails } from "./Ticket";
import { TicketDesk } from "./TicketDesk";
import { useStore } from "./useStore";

/** The ticket is torn first, then the guest walks in. */
const TEAR_MILLISECONDS = 700;
const LOOK_EVERY = 10_000;
/** The show does not exist, or not any more. */
const GONE_STATUSES = new Set([404, 410]);
/** An instance of the Director may hear of a new show a second later. */
const LISTING = { every: 1_000, within: 4_000 };

interface Stay {
  visit: Visit;
  room: Room;
  call: VoiceCall;
  wallet: Wallet;
  counter: TicketCounter;
}

/** A whole evening: the entrance, the room and the way out. */
export function ShowVisit({ invitation = null, showId }: { showId: string; invitation?: Table | null }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const screen = useRef<HTMLDivElement>(null);
  const stage = useRef<HTMLDivElement>(null);
  const [stay, setStay] = useState<Stay | null>(null);

  useEffect(() => {
    if (!canvas.current || !screen.current || !stage.current) return;
    const element = stage.current;
    const visit = new Visit(showId, director);
    const room = new Room(canvas.current, screen.current, visit);
    const call = new VoiceCall(director.openVoice);
    const wallet = new Wallet(director);
    const counter = new TicketCounter(showId, director, wallet);
    const resize = () => {
      const { actionBarHeight, headerHeight } = room.resize(element.clientWidth, element.clientHeight);
      element.parentElement?.style.setProperty("--bar", `${actionBarHeight}px`);
      element.parentElement?.style.setProperty("--header", `${headerHeight}px`);
    };
    const observer = new ResizeObserver(resize);
    observer.observe(element);
    // The signs outside are written with a font that may still be loading.
    void document.fonts.load("40px Playball", text.tagline).then(resize);
    setStay({ visit, room, call, wallet, counter });
    return () => {
      observer.disconnect();
      counter.close();
      call.leave();
      room.dispose();
      visit.leave();
    };
  }, [showId]);

  return (
    <main className="visit">
      <div className="stage" ref={stage}>
        <canvas ref={canvas} role="img" aria-label={text.room.canvas} />
        <div className="screen" ref={screen} hidden />
        {stay && <Doorway stay={stay} invitation={invitation} />}
      </div>
      {stay && <Interior stay={stay} />}
    </main>
  );
}

function Interior({ stay }: { stay: Stay }) {
  const { phase } = useStore(stay.room.view);
  return phase === "inside" ? <RoomInterior room={stay.room} visit={stay.visit} call={stay.call} /> : null;
}

function Doorway({ invitation, stay: { counter, room, visit, wallet } }: { stay: Stay; invitation: Table | null }) {
  const { phase } = useStore(room.view);
  const { content, cue } = useStore(visit.store);
  const [isTorn, setIsTorn] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const { sale } = useStore(counter.store);
  const [show, setShow] = useState<ShowSummary | null>();
  const [needsTicket, setNeedsTicket] = useState(false);
  const [isMissing, setIsMissing] = useState(false);
  const [isUnreachable, setIsUnreachable] = useState(false);

  const peek = useCallback(() => {
    visit
      .peek()
      .then(() => {
        setIsUnreachable(false);
        setNeedsTicket(false);
      })
      .catch((error: unknown) => {
        if (error instanceof RefusedError && error.code === "ticket_required") setNeedsTicket(true);
        else if (error instanceof RefusedError && error.status === 404) setIsMissing(true);
        else setIsUnreachable(true);
      });
  }, [visit]);
  useEffect(() => {
    peek();
    // Someone who waits outside sees the doors open.
    const timer = setInterval(() => {
      if (room.view.read().phase === "outside") peek();
    }, LOOK_EVERY);
    return () => clearInterval(timer);
  }, [peek, room]);

  useEffect(() => {
    let isGone = false;
    const look = async () => {
      const find = () => director.readShow(visit.showId).catch(asMissing);
      const listed = await askUntil(find, (found) => found !== undefined, LISTING);
      if (isGone) return;
      setShow(listed ?? null);
      // Only then can there be a ticket that the guest may want to return.
      if (listed?.ticketPricePoints !== undefined) await counter.refresh();
    };
    look().catch(() => {});
    const timer = setInterval(() => {
      if (room.view.read().phase === "outside") look().catch(() => {});
    }, LOOK_EVERY);
    return () => {
      isGone = true;
      clearInterval(timer);
    };
  }, [counter, room, visit]);

  if (phase !== "outside") return null;
  // While the points of a returned ticket are on their way, the desk is in charge.
  const hasLostTicket = sale?.order !== undefined && sale.order.status !== "issued";
  if (needsTicket || hasLostTicket) return <TicketDesk counter={counter} wallet={wallet} show={show} onIssued={peek} />;
  if (isMissing || !content || !cue) {
    return (
      <div className="ticket">
        <p className="ticketFoot">
          <span>{isMissing ? text.ticket.notFound : isUnreachable ? text.ticket.failed : text.ticket.loading}</span>
          {isMissing && <Link href="/">{text.ticket.backHome}</Link>}
        </p>
      </div>
    );
  }

  const enter = async (displayName: string, isStraight: boolean) => {
    if (isTorn) return;
    setNotice(null);
    // The sound must be started inside the click itself, not after an answer.
    const session = prepare(displayName);
    setIsTorn(true);
    room.wakeSound();
    const failure = await session;
    if (failure) {
      setIsTorn(false);
      setNotice(failure);
      return;
    }
    visit.enter();
    setTimeout(() => room.walkIn(isStraight), isStraight ? 0 : TEAR_MILLISECONDS);
  };
  const prepare = async (displayName: string): Promise<string | null> => {
    try {
      await director.openGuestSession(displayName);
      rememberName(displayName);
    } catch (error) {
      return explain(error);
    }
    if (!invitation) return null;
    try {
      await director.takeSeat(invitation.tableId, invitation.inviteCode);
      remember(inviteKey(invitation.tableId), invitation.inviteCode);
    } catch (error) {
      // A full table must not keep anybody from the show.
      visit.setNotice(explain(error));
    }
    return null;
  };

  const segment = segmentAt(cue, visit.clock.serverNow());
  const { kind } = segment;
  const giveBack = () => {
    setNotice(null);
    void counter.giveBack().catch((error: unknown) => setNotice(explain(error)));
  };
  const canGiveBack = sale?.order?.status === "issued" && !sale.order.isAdmitted && !isTorn;
  const details: TicketDetails = {
    title: content.title,
    mode: content.mode,
    sceneryName: nameOfScenery(cue.sceneryKey),
    startsAtMilliseconds: startOf(cue),
    doorsOpenAtMilliseconds: kind === "closed" ? (segment.endsAtMilliseconds ?? null) : null,
    closedBecause: kind === "closed" || kind === "cancelled" ? kind : kind === "finished" ? "over" : null,
  };
  return (
    <Ticket
      details={details}
      invitation={invitation}
      notice={notice}
      isTorn={isTorn}
      onEnter={(name, isStraight) => void enter(name, isStraight)}
      onGiveBack={canGiveBack ? giveBack : undefined}
    />
  );
}

function asMissing(error: unknown): undefined {
  if (error instanceof RefusedError && GONE_STATUSES.has(error.status)) return undefined;
  throw error;
}

/** Known only before the show, while waiting is what the room does. */
function startOf(cue: Parameters<typeof segmentAt>[0]): number | null {
  return [cue.current, cue.next].find((segment) => segment?.kind === "waiting")?.endsAtMilliseconds ?? null;
}

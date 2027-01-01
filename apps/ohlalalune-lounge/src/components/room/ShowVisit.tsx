"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";

import { director, RefusedError, type ShowSummary, type Table } from "@/api/director";
import { recallName, rememberName } from "@/components/common/guestName";
import { remember } from "@/components/common/remembered";
import { useStore } from "@/components/common/useStore";
import { useWish } from "@/components/common/useWish";
import { WishButton } from "@/components/common/WishButton";
import { Ticket, type TicketDetails } from "@/components/ticket/Ticket";
import { TicketDesk } from "@/components/ticket/TicketDesk";
import { segmentAt } from "@/live/cue";
import { askUntil } from "@/live/polling";
import { TicketCounter } from "@/live/ticketCounter";
import { Visit } from "@/live/visit";
import { VoiceCall } from "@/live/voiceCall";
import { arrive, isWalkingOverTo } from "@/live/walkOver";
import { Wallet } from "@/live/wallet";
import type { Arrival, Room } from "@/stage/room/room";
import { nameOfScenery } from "@/stage/sceneries/names";
import { explain } from "@/text/format";
import { text } from "@/text/vi";

import { openRoom } from "./openRoom";
import { RoomInterior } from "./RoomInterior";
import { inviteKey } from "./TablePanel";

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
    const visit = new Visit(showId, director);
    const { close, room } = openRoom({ canvas: canvas.current, screen: screen.current, stage: stage.current }, visit, {
      mayHaveTwoRows: true,
      showId,
    });
    const call = new VoiceCall(director.openVoice);
    const wallet = new Wallet(director);
    const counter = new TicketCounter(showId, director, wallet);
    setStay({ visit, room, call, wallet, counter });
    return () => {
      counter.close();
      call.leave();
      close();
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
  const { isWished, setIsWished } = useWish(visit.showId);
  const [isWalkingOver, setIsWalkingOver] = useState(() => isWalkingOverTo(visit.showId));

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

  const enter = async (displayName: string, arrival: Arrival) => {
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
    setTimeout(() => room.walkIn(arrival), arrival === "street" ? TEAR_MILLISECONDS : 0);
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
  const enterFromNextDoor = async () => {
    if (!isWalkingOverTo(visit.showId)) return;
    arrive();
    if (content && cue && !whyClosed(segmentAt(cue, visit.clock.serverNow()).kind)) {
      await enter(recallName() || text.ticket.defaultName, "next_door");
    }
    setIsWalkingOver(false);
  };

  if (phase !== "outside") return null;
  // While the points of a returned ticket are on their way, the desk is in charge.
  const hasLostTicket = sale?.order !== undefined && sale.order.status !== "issued";
  if (needsTicket || hasLostTicket) return <TicketDesk counter={counter} wallet={wallet} show={show} onIssued={peek} />;
  if (isWalkingOver && content && cue) return <NextDoor onArrive={() => void enterFromNextDoor()} />;
  if (isMissing || !content || !cue) {
    return (
      <div className="ticket">
        <p className="ticketFoot">
          <span>{isMissing ? text.ticket.notFound : isUnreachable ? text.ticket.failed : text.ticket.loading}</span>
          {!isMissing && isUnreachable && (
            <button type="button" onClick={peek}>
              {text.ticket.tryAgain}
            </button>
          )}
          {(isMissing || isUnreachable) && <Link href="/">{text.ticket.backHome}</Link>}
        </p>
      </div>
    );
  }

  const segment = segmentAt(cue, visit.clock.serverNow());
  const { kind } = segment;
  const giveBack = () => {
    setNotice(null);
    void counter.giveBack().catch((error: unknown) => setNotice(explain(error)));
  };
  const canBeReminded = kind === "closed" && content.mode === "once" && show?.ticketPricePoints === undefined;
  const canGiveBack = sale?.order?.status === "issued" && !sale.order.isAdmitted && !isTorn;
  const details: TicketDetails = {
    title: content.title,
    mode: content.mode,
    sceneryName: nameOfScenery(cue.sceneryKey),
    startsAtMilliseconds: startOf(cue),
    doorsOpenAtMilliseconds: kind === "closed" ? (segment.endsAtMilliseconds ?? null) : null,
    closedBecause: whyClosed(kind),
  };
  return (
    <Ticket
      details={details}
      invitation={invitation}
      notice={notice}
      isTorn={isTorn}
      onEnter={(name, isStraight) => void enter(name, isStraight ? "straight" : "street")}
      onGiveBack={canGiveBack ? giveBack : undefined}
      extra={canBeReminded && <WishButton showId={visit.showId} wish="reminder" isWished={isWished} onChange={setIsWished} />}
    />
  );
}

/** Shown for the moment between two rooms. */
function NextDoor({ onArrive }: { onArrive(): void }) {
  useEffect(() => {
    const timer = setTimeout(onArrive);
    return () => clearTimeout(timer);
  }, [onArrive]);
  return (
    <div className="ticket isBetweenRooms">
      <p className="ticketFoot">
        <span role="status">{text.ticket.loading}</span>
      </p>
    </div>
  );
}

function whyClosed(kind: ReturnType<typeof segmentAt>["kind"]): TicketDetails["closedBecause"] {
  if (kind === "closed" || kind === "cancelled") return kind;
  return kind === "finished" ? "over" : null;
}

function asMissing(error: unknown): undefined {
  if (error instanceof RefusedError && GONE_STATUSES.has(error.status)) return undefined;
  throw error;
}

/** Known only before the show, while waiting is what the room does. */
function startOf(cue: Parameters<typeof segmentAt>[0]): number | null {
  return [cue.current, cue.next].find((segment) => segment?.kind === "waiting")?.endsAtMilliseconds ?? null;
}

"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";

import { director, RefusedError, type Table } from "@/api/director";
import { segmentAt } from "@/live/cue";
import { Visit } from "@/live/visit";
import { VoiceCall } from "@/live/voiceCall";
import { Room } from "@/room/room";
import { nameOfScenery } from "@/sceneries";
import { explain } from "@/text/format";
import { text } from "@/text/vi";

import { remember } from "./remembered";
import { RoomInterior } from "./RoomInterior";
import { inviteKey } from "./TablePanel";
import { NAME_KEY, Ticket, type TicketDetails } from "./Ticket";
import { useStore } from "./useStore";

/** The ticket is torn first, then the guest walks in. */
const TEAR_MILLISECONDS = 700;

interface Stay {
  visit: Visit;
  room: Room;
  call: VoiceCall;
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
    const resize = () => {
      const { actionBarHeight, headerHeight } = room.resize(element.clientWidth, element.clientHeight);
      element.parentElement?.style.setProperty("--bar", `${actionBarHeight}px`);
      element.parentElement?.style.setProperty("--header", `${headerHeight}px`);
    };
    const observer = new ResizeObserver(resize);
    observer.observe(element);
    // The signs outside are written with a font that may still be loading.
    void document.fonts.load("40px Playball", text.tagline).then(resize);
    setStay({ visit, room, call });
    return () => {
      observer.disconnect();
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
  return phase === "inside" ? <RoomInterior {...stay} /> : null;
}

function Doorway({ invitation, stay: { room, visit } }: { stay: Stay; invitation: Table | null }) {
  const { phase } = useStore(room.view);
  const { content, cue } = useStore(visit.store);
  const [isTorn, setIsTorn] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [isMissing, setIsMissing] = useState(false);
  const [isUnreachable, setIsUnreachable] = useState(false);

  const peek = useCallback(() => {
    visit
      .peek()
      .then(() => setIsUnreachable(false))
      .catch((error: unknown) => {
        if (error instanceof RefusedError && error.status === 404) setIsMissing(true);
        else setIsUnreachable(true);
      });
  }, [visit]);
  useEffect(() => {
    peek();
    // Someone who waits outside sees the doors open.
    const timer = setInterval(() => {
      if (room.view.read().phase === "outside") peek();
    }, 10_000);
    return () => clearInterval(timer);
  }, [peek, room]);

  if (phase !== "outside") return null;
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
      remember(NAME_KEY, displayName);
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

  const kind = segmentAt(cue, visit.clock.serverNow()).kind;
  const details: TicketDetails = {
    title: content.title,
    mode: content.mode,
    sceneryName: nameOfScenery(cue.sceneryKey),
    startsAtMilliseconds: startOf(cue),
    closedBecause: kind === "closed" || kind === "cancelled" ? kind : kind === "finished" ? "over" : null,
  };
  return (
    <Ticket
      details={details}
      invitation={invitation}
      notice={notice}
      isTorn={isTorn}
      onEnter={(name, isStraight) => void enter(name, isStraight)}
    />
  );
}

/** Known only before the show, while waiting is what the room does. */
function startOf(cue: Parameters<typeof segmentAt>[0]): number | null {
  return [cue.current, cue.next].find((segment) => segment?.kind === "waiting")?.endsAtMilliseconds ?? null;
}

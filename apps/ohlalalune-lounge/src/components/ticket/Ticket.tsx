"use client";

import Link from "next/link";
import { type FormEvent, type ReactNode, useState } from "react";

import type { Table } from "@/api/director";
import { ConfirmButton } from "@/components/common/ConfirmButton";
import { recallName, LONGEST_NAME } from "@/components/common/guestName";
import { formatDate, formatTime } from "@/text/format";
import { text } from "@/text/vi";

export interface TicketDetails {
  title: string;
  mode: "once" | "loop";
  sceneryName: string;
  startsAtMilliseconds: number | null;
  /** Known while the doors are still closed. */
  doorsOpenAtMilliseconds: number | null;
  /** Why nobody can go in now. */
  closedBecause: "closed" | "over" | "cancelled" | null;
}

interface TicketProps {
  details: TicketDetails;
  invitation: Table | null;
  notice: string | null;
  isTorn: boolean;
  onEnter(displayName: string, isStraight: boolean): void;
  /** Missing when there is no ticket that could be returned. */
  onGiveBack?: () => void;
  /** Something more to do at a closed door. */
  extra?: ReactNode;
}

export function Ticket({ details, extra, invitation, isTorn, notice, onEnter, onGiveBack }: TicketProps) {
  const [name, setName] = useState(() => recallName());
  const enter = (isStraight: boolean) => onEnter(name.trim() || text.ticket.defaultName, isStraight);
  const submit = (event: FormEvent) => {
    event.preventDefault();
    enter(false);
  };
  const { closedBecause, mode, startsAtMilliseconds } = details;

  return (
    <form className={isTorn ? "ticket torn" : "ticket"} onSubmit={submit}>
      <div className="ticketPaper">
        <div className="ticketBody">
          <h1>{details.title}</h1>
          <p>{details.sceneryName}</p>
          <p>
            {mode === "loop" && text.ticket.alwaysOpen}
            {mode === "once" && startsAtMilliseconds !== null && (
              <>
                {formatDate(startsAtMilliseconds)}
                <br />
                {text.ticket.startsAt(formatTime(startsAtMilliseconds))}
              </>
            )}
            {mode === "once" && startsAtMilliseconds === null && !closedBecause && text.ticket.playing}
          </p>
          {invitation && <p className="ticketInvitation">{text.ticket.invited(invitation.tableNumber)}</p>}
          <label>
            {text.ticket.yourName}
            <input
              value={name}
              onChange={(event) => setName(event.target.value)}
              maxLength={LONGEST_NAME}
              placeholder={text.ticket.defaultName}
              autoComplete="nickname"
            />
          </label>
        </div>
        {closedBecause ? (
          <div className="ticketStub isClosed">
            {details.doorsOpenAtMilliseconds === null
              ? text.ticket[closedBecause]
              : text.ticket.doorsOpenAt(formatTime(details.doorsOpenAtMilliseconds))}
          </div>
        ) : (
          <button className="ticketStub" type="submit">
            <svg viewBox="0 0 34 34" aria-hidden="true">
              <circle cx="9" cy="26" r="4" />
              <circle cx="25" cy="26" r="4" />
              <path d="M11 22 23 5M23 22 11 5" />
            </svg>
            {text.ticket.tear}
          </button>
        )}
      </div>
      <div className="ticketFoot">
        {notice && <span role="alert">{notice}</span>}
        {extra}
        {closedBecause ? (
          <Link href="/">{text.ticket.backHome}</Link>
        ) : (
          <button type="button" onClick={() => enter(true)}>
            {text.ticket.goStraight}
          </button>
        )}
        {onGiveBack && (
          <ConfirmButton question={text.counter.confirmGiveBack} onConfirm={onGiveBack}>
            {text.counter.giveBack}
          </ConfirmButton>
        )}
      </div>
    </form>
  );
}

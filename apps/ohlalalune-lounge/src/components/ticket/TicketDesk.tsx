"use client";

import Link from "next/link";
import { type FormEvent, useEffect, useState } from "react";

import type { ShowSummary, TicketOrder } from "@/api/director";
import { LONGEST_NAME, recallName, rememberName } from "@/components/common/guestName";
import { SceneryPicture } from "@/components/common/SceneryPicture";
import { useStore } from "@/components/common/useStore";
import { useWish } from "@/components/common/useWish";
import { VoucherForm } from "@/components/common/VoucherForm";
import { WishButton } from "@/components/common/WishButton";
import type { TicketCounter } from "@/live/ticketCounter";
import type { Wallet } from "@/live/wallet";
import { nameOfScenery } from "@/stage/sceneries";
import { explain, formatDate, formatTime } from "@/text/format";
import { text } from "@/text/vi";

interface TicketDeskProps {
  counter: TicketCounter;
  wallet: Wallet;
  /** Null when the show is no longer on the calendar, missing while that is not known. */
  show: ShowSummary | null | undefined;
  /** The guest has a ticket now and may see the door. */
  onIssued(): void;
}

const words = text.counter;
const ENDINGS: Partial<Record<TicketOrder["status"], string>> = {
  declined: words.declined,
  expired: words.expired,
  refunded: words.refunded,
};
const REFRESH_EVERY = 10_000;

/** Stands at the door of a show that sells tickets. */
export function TicketDesk({ counter, onIssued, show, wallet }: TicketDeskProps) {
  const { sale } = useStore(counter.store);
  const { hasWelcomeGift, isKnown, isStranger, points } = useStore(wallet.store);
  const [name, setName] = useState(recallName);
  const [isBusy, setIsBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const { isWished, setIsWished } = useWish(counter.showId);

  useEffect(() => {
    let isGone = false;
    const look = async () => {
      await wallet.refresh();
      if (wallet.store.read().isStranger) return;
      const order = await counter.refresh();
      if (order?.status === "issued" && !isGone) onIssued();
    };
    const lookQuietly = () => void look().catch(() => {});
    lookQuietly();
    // Places come back when somebody returns a ticket.
    const timer = setInterval(lookQuietly, REFRESH_EVERY);
    return () => {
      isGone = true;
      clearInterval(timer);
    };
  }, [counter, onIssued, wallet]);

  const attempt = async (work: () => Promise<void>) => {
    setIsBusy(true);
    setProblem(null);
    await work().catch((error: unknown) => setProblem(explain(error)));
    setIsBusy(false);
  };
  const welcome = () =>
    attempt(async () => {
      const displayName = name.trim() || text.ticket.defaultName;
      rememberName(displayName);
      await wallet.welcome(displayName);
      await counter.refresh();
    });
  const buy = () =>
    attempt(async () => {
      if ((await counter.buy())?.status === "issued") onIssued();
    });

  const status = sale?.order?.status;
  const price = sale?.pricePoints ?? show?.ticketPricePoints ?? 0;
  const remaining = sale?.remaining ?? show?.ticketsRemaining ?? 0;
  const needsWelcome = isStranger || (isKnown && !hasWelcomeGift);
  const isShort = isKnown && !needsWelcome && points < price;
  const isPrinting = status === "awaiting_payment";
  const isRefunding = status === "refunding";
  const label = isPrinting
    ? words.printing
    : isRefunding
      ? words.refunding
      : show === undefined
        ? text.ticket.loading
        : !show
          ? words.gone
          : needsWelcome
            ? text.wallet.welcome
            : sale?.isOpen === false
              ? words.closed
              : remaining === 0
                ? words.soldOut
                : words.buy;
  const canPress = needsWelcome || (sale?.isOpen === true && remaining > 0 && points >= price);
  const submit = (event: FormEvent) => {
    event.preventDefault();
    void (needsWelcome ? welcome() : buy());
  };
  const ending = status && ENDINGS[status];

  return (
    <>
      <div className="deskBackdrop">{show && <SceneryPicture sceneryKey={show.sceneryKey} accentColor={show.accentColor} />}</div>
      <div className="ticket">
        <form className={isPrinting || isRefunding ? "ticketPaper isPrinting" : "ticketPaper"} onSubmit={submit}>
          <div className="ticketBody">
            <h1>{show === undefined ? text.ticket.loading : (show?.title ?? words.gone)}</h1>
            {show && (
              <>
                <p>{nameOfScenery(show.sceneryKey)}</p>
                <p>
                  {formatDate(show.startsAtMilliseconds)}
                  <br />
                  {text.ticket.startsAt(formatTime(show.startsAtMilliseconds))}
                </p>
              </>
            )}
            <dl className="priceTag">
              <div>
                <dt>{words.price}</dt>
                <dd>{text.wallet.points(price)}</dd>
              </div>
              {isKnown && (
                <div>
                  <dt>{words.yourWallet}</dt>
                  <dd>{text.wallet.points(points)}</dd>
                </div>
              )}
            </dl>
            {show && <p>{text.home.remaining(remaining)}</p>}
            {isStranger && (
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
            )}
          </div>
          <button className="ticketStub" type="submit" disabled={isBusy || isPrinting || isRefunding || !show || !canPress}>
            {label}
          </button>
        </form>
        <div className="ticketFoot">
          {problem && <span role="alert">{problem}</span>}
          {!problem && ending && <span role="status">{ending}</span>}
          {show && sale?.isOpen && remaining === 0 && !isPrinting && !isRefunding && (
            <WishButton showId={show.showId} wish="place" isWished={isWished} onChange={setIsWished} />
          )}
          {show && isShort && !isPrinting && !isRefunding && (
            <>
              <p>{words.short(price - points)}</p>
              <VoucherForm wallet={wallet} />
            </>
          )}
          <Link href="/">{text.ticket.backHome}</Link>
        </div>
      </div>
    </>
  );
}

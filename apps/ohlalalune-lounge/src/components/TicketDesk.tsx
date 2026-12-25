"use client";

import Link from "next/link";
import { type FormEvent, useEffect, useState } from "react";

import type { PaymentMethod, ShowSummary, TicketOrder } from "@/api/director";
import type { TicketCounter } from "@/live/ticketCounter";
import type { Wallet } from "@/live/wallet";
import { nameOfScenery } from "@/sceneries";
import { explain, formatDate, formatMoney, formatTime } from "@/text/format";
import { text } from "@/text/vi";

import { CardPayment, wasPaymentSent } from "./CardPayment";
import { LONGEST_NAME, recallName, rememberName } from "./guestName";
import { SceneryPicture } from "./SceneryPicture";
import { useStore } from "./useStore";
import { useWish } from "./useWish";
import { VoucherForm } from "./VoucherForm";
import { WishButton } from "./WishButton";

interface TicketDeskProps {
  counter: TicketCounter;
  wallet: Wallet;
  /** Null when the show is no longer on the calendar, missing while that is not known. */
  show: ShowSummary | null | undefined;
  /** The guest has a ticket now and may see the door. */
  onIssued(): void;
}

const words = text.counter;
const ENDINGS: Record<PaymentMethod, Partial<Record<TicketOrder["status"], string>>> = {
  points: { declined: words.declined, expired: words.expired, refunded: words.refunded },
  card: {
    declined: words.card.declined,
    expired: words.card.expired,
    refunding: words.card.refunding,
    refunded: words.card.refunded,
    refund_failed: words.card.refundFailed,
    repaid: words.card.repaid,
  },
};
const REFRESH_EVERY = 10_000;

/** Stands at the door of a show that sells tickets. */
export function TicketDesk({ counter, onIssued, show, wallet }: TicketDeskProps) {
  const { sale } = useStore(counter.store);
  const { hasWelcomeGift, isKnown, isStranger, points } = useStore(wallet.store);
  const [name, setName] = useState(recallName);
  const [isBusy, setIsBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [isSent, setIsSent] = useState(wasPaymentSent);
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
  const buy = (method: PaymentMethod) =>
    attempt(async () => {
      setIsSent(false);
      const order = await counter.buy(method);
      if (order?.status === "issued") onIssued();
      else if (order?.payUrl) location.assign(order.payUrl);
    });
  const giveUp = () =>
    attempt(async () => {
      if ((await counter.giveBack())?.status === "issued") onIssued();
    });

  const order = sale?.order;
  const status = order?.status;
  const price = sale?.pricePoints ?? show?.ticketPricePoints ?? 0;
  const remaining = sale?.remaining ?? show?.ticketsRemaining ?? 0;
  const needsWelcome = isStranger || (isKnown && !hasWelcomeGift);
  const isShort = isKnown && !needsWelcome && points < price;
  const isPrinting = status === "awaiting_payment";
  const isCard = order?.method === "card";
  const isRefunding = status === "refunding" && !isCard;
  const label = isPrinting
    ? isCard
      ? cardLabel(order, isSent)
      : words.printing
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
  const canOrder = sale?.isOpen === true && remaining > 0 && !needsWelcome && !isPrinting && !isRefunding;
  const canPress = needsWelcome || (canOrder && points >= price);
  const submit = (event: FormEvent) => {
    event.preventDefault();
    void (needsWelcome ? welcome() : buy("points"));
  };
  const ending = order && ENDINGS[order.method][order.status];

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
                {sale?.priceVnd !== undefined && <dd>{words.card.or(formatMoney(sale.priceVnd))}</dd>}
              </div>
              {isKnown && (
                <div>
                  <dt>{words.yourWallet}</dt>
                  <dd>{text.wallet.points(points)}</dd>
                </div>
              )}
            </dl>
            {show && !isPrinting && <p>{text.home.remaining(remaining)}</p>}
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
          {show && canOrder && sale.priceVnd !== undefined && (
            <>
              <button className="payByCard" type="button" disabled={isBusy} onClick={() => void buy("card")}>
                {words.card.pay(formatMoney(sale.priceVnd))}
              </button>
              <p>{words.card.trial}</p>
            </>
          )}
          {order && isCard && isPrinting && (
            <CardPayment order={order} isSent={isSent} isBusy={isBusy} onGiveUp={() => void giveUp()} />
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

function cardLabel({ payUrl }: TicketOrder, isSent: boolean): string {
  if (isSent) return words.card.confirming;
  return payUrl ? words.card.waiting : words.card.opening;
}

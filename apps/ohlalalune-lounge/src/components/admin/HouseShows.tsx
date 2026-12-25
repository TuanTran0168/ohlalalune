"use client";

import Link from "next/link";
import { type FormEvent, useState } from "react";

import { house, type HouseSale, type HouseShow, type Permission, type SaleTerms } from "@/api/staff";
import { ConfirmButton } from "@/components/ConfirmButton";
import { nameOfScenery } from "@/sceneries";
import { formatDate, formatTime } from "@/text/format";
import { houseText } from "@/text/house";

import { PlacePicture } from "./PlacePicture";
import { SaleFields, USUAL_TERMS } from "./SaleFields";
import { useChange } from "./useHouse";

const words = houseText.shows;

interface HouseShowsProps {
  shows: HouseShow[];
  acceptsCards: boolean;
  may(permission: Permission): boolean;
  onChanged(): Promise<void>;
  onSignedOut(): void;
}

export function HouseShows({ shows, ...helpers }: HouseShowsProps) {
  const upcoming = shows
    .filter((show) => !show.isOver)
    .sort((one, other) => one.startsAtMilliseconds - other.startsAtMilliseconds);
  const evenings = upcoming.filter((show) => show.mode === "once");
  const alwaysOpen = upcoming.filter((show) => show.mode === "loop");
  const past = shows.filter((show) => show.isOver);
  return (
    <>
      <section aria-labelledby="upcoming">
        <h2 id="upcoming">{words.upcoming}</h2>
        {evenings.length === 0 && <p className="empty">{words.none}</p>}
        {evenings.map((show) => (
          <ShowSlip key={show.showId} show={show} {...helpers} />
        ))}
      </section>
      {alwaysOpen.length > 0 && (
        <section aria-labelledby="alwaysOpen">
          <h2 id="alwaysOpen">{words.alwaysOpen}</h2>
          {alwaysOpen.map((show) => (
            <ShowSlip key={show.showId} show={show} {...helpers} />
          ))}
        </section>
      )}
      {past.length > 0 && (
        <details>
          <summary>
            {words.past} ({past.length})
          </summary>
          <section>
            {past.map((show) => (
              <ShowSlip key={show.showId} show={show} {...helpers} />
            ))}
          </section>
        </details>
      )}
    </>
  );
}

type ShowSlipProps = Omit<HouseShowsProps, "shows"> & { show: HouseShow };

function ShowSlip({ acceptsCards, may, onChanged, onSignedOut, show }: ShowSlipProps) {
  const [isSelling, setIsSelling] = useState(false);
  const { change, isBusy, problem } = useChange(onSignedOut);
  const isEvening = show.mode === "once";
  const { ticketSale } = show;
  const canChange = !show.isOver && isEvening;
  const cancel = () =>
    void change(async () => {
      await house.cancel(show.showId);
      await onChanged();
    });
  const sell = (terms: SaleTerms) =>
    void change(async () => {
      await house.sell(show.showId, terms);
      await onChanged();
      setIsSelling(false);
    });
  return (
    <article className="slip showSlip" aria-label={show.title} data-is-over={show.isOver}>
      {!show.isOver && (
        <PlacePicture sceneryKey={show.sceneryKey} atMilliseconds={isEvening ? show.startsAtMilliseconds : undefined} />
      )}
      <div className="fieldStack">
        <header>
          <h3>{show.title}</h3>
          <p>
            {show.mode === "loop"
              ? words.always
              : `${formatDate(show.startsAtMilliseconds)}, ${formatTime(show.startsAtMilliseconds)}`}
            <br />
            <span className="quietWords">{nameOfScenery(show.sceneryKey)}</span>
          </p>
          <State show={show} />
        </header>
        {ticketSale && <House sale={ticketSale} />}
        {problem && <p role="alert">{problem}</p>}
        {isSelling && <SaleForm acceptsCards={acceptsCards} sale={ticketSale} isBusy={isBusy} onSave={sell} />}
        <div className="choices">
          {!show.isOver && (
            <Link className="button" href={`/shows/${show.showId}`}>
              {words.visit}
            </Link>
          )}
          {canChange && show.canSellTickets && may("sell_tickets") && (
            <button className="button" type="button" aria-expanded={isSelling} onClick={() => setIsSelling(!isSelling)}>
              {ticketSale ? words.change : words.sell}
            </button>
          )}
          {canChange && may("cancel_shows") && (
            <ConfirmButton className="button grave" question={words.confirmCancel(ticketSale?.held ?? 0)} onConfirm={cancel}>
              {words.cancel}
            </ConfirmButton>
          )}
        </div>
      </div>
    </article>
  );
}

function State({ show }: { show: HouseShow }) {
  const state = stateOf(show);
  return (
    <p className="slipState" data-state={state}>
      {words[state]}
    </p>
  );
}

function stateOf(show: HouseShow): "cancelled" | "over" | "free" | "open" | "closed" {
  if (show.status === "cancelled") return "cancelled";
  if (show.isOver) return "over";
  if (!show.ticketSale) return "free";
  return show.ticketSale.isOpen ? "open" : "closed";
}

/** These hold no place any more, and are worth a word only when there are some. */
const GOING_BACK = new Set(["refunding", "refundFailed"]);

/** The house as a row of light: who is inside, who has a ticket, who is paying. */
function House({ sale }: { sale: HouseSale }) {
  const parts = {
    admitted: sale.admitted,
    issued: sale.issued - sale.admitted,
    awaiting: sale.awaiting,
    refunding: sale.refunding,
    refundFailed: sale.refundFailed,
  };
  const keys = Object.keys(parts) as (keyof typeof parts)[];
  return (
    <div className="house">
      <p>{words.sold(sale.held, sale.capacity)}</p>
      <div className="houseLights" aria-hidden="true">
        {keys
          .filter((key) => !GOING_BACK.has(key))
          .map((key) => (
            <span key={key} data-kind={key} style={{ width: `${(100 * parts[key]) / sale.capacity}%` }} />
          ))}
      </div>
      <ul>
        {keys
          .filter((key) => !GOING_BACK.has(key) || parts[key] > 0)
          .map((key) => (
            <li key={key} data-kind={key}>
              <strong>{parts[key].toLocaleString("vi-VN")}</strong> {words.counts[key]}
            </li>
          ))}
      </ul>
    </div>
  );
}

interface SaleFormProps {
  sale?: HouseSale;
  acceptsCards: boolean;
  isBusy: boolean;
  onSave(terms: SaleTerms): void;
}

/** A price for cards from earlier is dropped when the house takes none now: it would be refused. */
const termsOf = ({ capacity, isOpen, pricePoints, priceVnd }: SaleTerms, acceptsCards: boolean): SaleTerms => ({
  pricePoints,
  capacity,
  isOpen,
  ...(acceptsCards && priceVnd !== undefined && { priceVnd }),
});

function SaleForm({ acceptsCards, isBusy, onSave, sale }: SaleFormProps) {
  const [terms, setTerms] = useState<SaleTerms>(() => termsOf(sale ?? USUAL_TERMS, acceptsCards));
  const submit = (event: FormEvent) => {
    event.preventDefault();
    onSave(terms);
  };
  return (
    <form className="fields" onSubmit={submit}>
      <SaleFields acceptsCards={acceptsCards} terms={terms} onChange={setTerms} />
      <label className="check">
        <input
          type="checkbox"
          checked={terms.isOpen}
          onChange={(event) => setTerms({ ...terms, isOpen: event.target.checked })}
        />
        {words.isOpen}
      </label>
      <button className="button primary" type="submit" disabled={isBusy}>
        {words.save}
      </button>
    </form>
  );
}

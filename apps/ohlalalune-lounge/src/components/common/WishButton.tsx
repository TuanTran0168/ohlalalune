"use client";

import Link from "next/link";
import { useState } from "react";

import { director, type ShowWish } from "@/api/director";
import { explain } from "@/text/format";
import { text } from "@/text/vi";

import { recallName } from "./guestName";

interface WishButtonProps {
  showId: string;
  wish: ShowWish;
  isWished: boolean;
  onChange(isWished: boolean): void;
}

/** Asks the house to tell this guest something later. A second press takes it back. */
export function WishButton({ isWished, onChange, showId, wish }: WishButtonProps) {
  const [isBusy, setIsBusy] = useState(false);
  const [hasJustAsked, setHasJustAsked] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const words = text.wishes[wish];
  const press = async () => {
    setIsBusy(true);
    setProblem(null);
    try {
      if (isWished) await director.dropShowWish(showId);
      else {
        // Also for somebody who was never here: there has to be someone to tell.
        await director.openGuestSession(recallName() || text.ticket.defaultName);
        await director.wishForShow(showId, wish);
      }
      setHasJustAsked(!isWished);
      onChange(!isWished);
    } catch (error) {
      setProblem(explain(error));
    }
    setIsBusy(false);
  };
  return (
    <>
      <button type="button" className="button" aria-pressed={isWished} disabled={isBusy} onClick={() => void press()}>
        {isWished ? words.asked : words.ask}
      </button>
      {isWished && hasJustAsked && (
        <Link className="button" href="/notices">
          {text.wishes.how}
        </Link>
      )}
      {problem && <span role="alert">{problem}</span>}
    </>
  );
}

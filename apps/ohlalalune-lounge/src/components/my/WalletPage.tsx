"use client";

import { useEffect, useState } from "react";

import { director } from "@/api/director";
import { recallName } from "@/components/common/guestName";
import { useAttempt } from "@/components/common/useAttempt";
import { useStore } from "@/components/common/useStore";
import { VoucherForm } from "@/components/common/VoucherForm";
import { Wallet } from "@/live/wallet";
import { text } from "@/text/vi";

const words = text.wallet;

export function WalletPage() {
  const [wallet] = useState(() => new Wallet(director));
  const { hasWelcomeGift, isKnown, isStranger, points } = useStore(wallet.store);
  const [isUnavailable, setIsUnavailable] = useState(false);
  const { attempt, isBusy, problem } = useAttempt();
  useEffect(() => {
    wallet.refresh().catch(() => setIsUnavailable(true));
  }, [wallet]);

  const welcome = () => attempt(() => wallet.welcome(recallName() || text.ticket.defaultName));
  return (
    <main className="page">
      <header className="pageHeader">
        <h1>{words.title}</h1>
        <p>{words.intro}</p>
      </header>
      {problem && <p role="alert">{problem}</p>}
      {!isKnown && !isStranger && (
        <p role={isUnavailable ? "alert" : "status"}>{isUnavailable ? words.unavailable : words.loading}</p>
      )}
      {(isKnown || isStranger) && (
        <section>
          <p className="balance">{words.points(points)}</p>
          {!hasWelcomeGift && (
            <div className="choices">
              <button className="primary" type="button" disabled={isBusy} onClick={() => void welcome()}>
                {words.welcome}
              </button>
            </div>
          )}
        </section>
      )}
      {isKnown && (
        <section>
          <h2>{words.voucher}</h2>
          <VoucherForm wallet={wallet} />
        </section>
      )}
    </main>
  );
}

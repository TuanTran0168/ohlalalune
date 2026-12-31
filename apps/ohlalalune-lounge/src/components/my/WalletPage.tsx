"use client";

import Link from "next/link";
import { useEffect, useState } from "react";

import { director } from "@/api/director";
import { recallName } from "@/components/common/guestName";
import { useStore } from "@/components/common/useStore";
import { VoucherForm } from "@/components/common/VoucherForm";
import { Wallet } from "@/live/wallet";
import { explain } from "@/text/format";
import { text } from "@/text/vi";

const words = text.wallet;

export function WalletPage() {
  const [wallet] = useState(() => new Wallet(director));
  const { hasWelcomeGift, isKnown, isStranger, points } = useStore(wallet.store);
  const [problem, setProblem] = useState<string | null>(null);
  const [isBusy, setIsBusy] = useState(false);
  useEffect(() => {
    wallet.refresh().catch(() => setProblem(words.unavailable));
  }, [wallet]);

  const welcome = async () => {
    setIsBusy(true);
    setProblem(null);
    await wallet.welcome(recallName() || text.ticket.defaultName).catch((error: unknown) => setProblem(explain(error)));
    setIsBusy(false);
  };
  return (
    <main className="page">
      <header className="pageHeader">
        <h1>{words.title}</h1>
        <p>{words.intro}</p>
        <p>
          <Link className="wayBack" href="/">
            {text.siteName}
          </Link>
        </p>
      </header>
      {problem && <p role="alert">{problem}</p>}
      {!isKnown && !isStranger && !problem && <p role="status">{words.loading}</p>}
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

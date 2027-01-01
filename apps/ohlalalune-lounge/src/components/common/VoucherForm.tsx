"use client";

import { type FormEvent, useState } from "react";

import type { Wallet } from "@/live/wallet";
import { text } from "@/text/vi";

import { useAttempt } from "./useAttempt";

const LONGEST_CODE = 20;

export function VoucherForm({ wallet }: { wallet: Wallet }) {
  const [code, setCode] = useState("");
  const [news, setNews] = useState<string | null>(null);
  const { attempt, isBusy, problem } = useAttempt();
  const redeem = (event: FormEvent) => {
    event.preventDefault();
    setNews(null);
    void attempt(async () => {
      setNews(text.wallet.redeemed(await wallet.redeem(code)));
      setCode("");
    });
  };
  return (
    <form className="voucher" onSubmit={redeem}>
      <input
        value={code}
        onChange={(event) => setCode(event.target.value)}
        maxLength={LONGEST_CODE}
        placeholder={text.wallet.voucherPlaceholder}
        aria-label={text.wallet.voucher}
        autoComplete="off"
        autoCapitalize="characters"
        required
      />
      <button className="button" type="submit" disabled={isBusy}>
        {text.wallet.redeem}
      </button>
      {(problem ?? news) && <p role="status">{problem ?? news}</p>}
    </form>
  );
}

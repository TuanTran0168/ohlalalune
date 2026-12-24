"use client";

import { type FormEvent, useState } from "react";

import type { Wallet } from "@/live/wallet";
import { explain } from "@/text/format";
import { text } from "@/text/vi";

const LONGEST_CODE = 20;

export function VoucherForm({ wallet }: { wallet: Wallet }) {
  const [code, setCode] = useState("");
  const [news, setNews] = useState<string | null>(null);
  const [isBusy, setIsBusy] = useState(false);
  const redeem = async (event: FormEvent) => {
    event.preventDefault();
    setIsBusy(true);
    setNews(null);
    try {
      setNews(text.wallet.redeemed(await wallet.redeem(code)));
      setCode("");
    } catch (error) {
      setNews(explain(error));
    }
    setIsBusy(false);
  };
  return (
    <form className="voucher" onSubmit={(event) => void redeem(event)}>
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
      {news && <p role="status">{news}</p>}
    </form>
  );
}

"use client";

import { type FormEvent, useState } from "react";

import { house, type Permission } from "@/api/staff";
import { formatDate, toLocalInput } from "@/text/format";
import { houseText } from "@/text/house";

import { NumberField } from "./NumberField";
import { useChange, useFresh } from "./useHouse";

const words = houseText.vouchers;
const REFRESH_EVERY = 10_000;
const USUAL_LIFETIME = 7 * 24 * 60 * 60_000;
const MAXIMUM_POINTS = 10_000;
const MAXIMUM_USES = 100_000;

export function Vouchers({ may, onSignedOut }: { may(permission: Permission): boolean; onSignedOut(): void }) {
  const { answer, isUnavailable, refresh } = useFresh(house.listVouchers, REFRESH_EVERY, onSignedOut);
  const [points, setPoints] = useState(100);
  const [maximumUses, setMaximumUses] = useState(20);
  const [expiresAt, setExpiresAt] = useState(() => toLocalInput(Date.now() + USUAL_LIFETIME));
  const [copiedCode, setCopiedCode] = useState<string | null>(null);
  const { change, isBusy, problem } = useChange(onSignedOut);
  const submit = (event: FormEvent) => {
    event.preventDefault();
    void change(async () => {
      await house.createVoucher(points, maximumUses, new Date(expiresAt).getTime());
      await refresh();
    });
  };
  const copy = (code: string) =>
    void navigator.clipboard
      .writeText(code)
      .then(() => setCopiedCode(code))
      .catch(() => {}); // The code stays on screen to be copied by hand.
  return (
    <div className="desk">
      <section>
        {isUnavailable && <p role="alert">{houseText.unavailable}</p>}
        {answer?.vouchers.length === 0 && <p className="empty">{words.none}</p>}
        {answer?.vouchers.map((voucher) => (
          <article className="slip voucherSlip" key={voucher.code}>
            <code>{voucher.code}</code>
            <p>
              {words.worth(voucher.points)}, {words.used(voucher.used, voucher.maximumUses)}
              <br />
              <span className="quietWords">{words.until(formatDate(voucher.expiresAtMilliseconds))}</span>
            </p>
            <button className="button" type="button" onClick={() => copy(voucher.code)}>
              {copiedCode === voucher.code ? words.copied : words.copy}
            </button>
          </article>
        ))}
      </section>
      {may("create_vouchers") ? (
        <form className="slip" onSubmit={submit}>
          <h2>{words.title}</h2>
          <div className="fields">
            <NumberField label={words.points} maximum={MAXIMUM_POINTS} value={points} onChange={setPoints} />
            <NumberField label={words.maximumUses} maximum={MAXIMUM_USES} value={maximumUses} onChange={setMaximumUses} />
          </div>
          <label className="field">
            {words.expiresAt}
            <input type="datetime-local" required value={expiresAt} onChange={(event) => setExpiresAt(event.target.value)} />
          </label>
          {problem && <p role="alert">{problem}</p>}
          <button className="button primary" type="submit" disabled={isBusy}>
            {words.submit}
          </button>
        </form>
      ) : (
        <p>{houseText.missingPermission.create_vouchers}</p>
      )}
    </div>
  );
}

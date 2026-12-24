"use client";

import { type FailedRefund, house } from "@/api/staff";
import { ConfirmButton } from "@/components/ConfirmButton";
import { formatDate, formatMoney } from "@/text/format";
import { houseText } from "@/text/house";

import { useChange, useFresh } from "./useHouse";

const words = houseText.failedRefunds;
const REFRESH_EVERY = 10_000;

/** Money that the bank did not take back. Shown only when there is some. */
export function FailedRefunds({ onSignedOut }: { onSignedOut(): void }) {
  const { answer, isUnavailable, refresh } = useFresh(house.listFailedRefunds, REFRESH_EVERY, onSignedOut);
  const { change, isBusy, problem } = useChange(onSignedOut);
  // "Nothing to pay back" and "not known" must not look the same.
  if (isUnavailable && !answer) return <p role="status">{words.unavailable}</p>;
  if (!answer?.failedRefunds.length) return null;
  const repay = ({ orderId }: FailedRefund) =>
    void change(async () => {
      await house.repayTicket(orderId);
      await refresh();
    });
  return (
    <section className="slip" aria-labelledby="failedRefunds">
      <h2 id="failedRefunds">{words.title}</h2>
      <p className="quietWords">{words.hint}</p>
      {problem && <p role="alert">{problem}</p>}
      <ul className="refunds">
        {answer.failedRefunds.map((refund) => (
          <li key={refund.orderId}>
            <p>
              <strong>{formatMoney(refund.priceVnd)}</strong>, {refund.showTitle}
              <br />
              <span className="quietWords">
                {formatDate(refund.failedAtMilliseconds)}, {words.order(refund.orderId)}
              </span>
            </p>
            <ConfirmButton className="button" question={words.confirm} isDisabled={isBusy} onConfirm={() => repay(refund)}>
              {words.repaid}
            </ConfirmButton>
          </li>
        ))}
      </ul>
    </section>
  );
}

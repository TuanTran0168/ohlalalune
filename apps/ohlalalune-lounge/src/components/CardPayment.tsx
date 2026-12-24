import type { TicketOrder } from "@/api/director";
import { formatTime } from "@/text/format";
import { text } from "@/text/vi";

const words = text.counter.card;

/** The way to the gateway and back, for an order that waits for a card. */
export function CardPayment(props: { order: TicketOrder; isSent: boolean; isBusy: boolean; onGiveUp(): void }) {
  const { isBusy, isSent, onGiveUp, order } = props;
  return (
    <div className="cardPayment" role="status">
      {isSent && <p>{words.confirmingHint}</p>}
      {!isSent && !order.payUrl && <p>{words.slow}</p>}
      {order.payableUntilMilliseconds && <p>{words.heldUntil(formatTime(order.payableUntilMilliseconds))}</p>}
      <div className="choices">
        {order.payUrl && (
          <a className={isSent ? "button" : "button primary"} href={order.payUrl}>
            {words.goOn}
          </a>
        )}
        <button type="button" disabled={isBusy} onClick={onGiveUp}>
          {words.giveUp}
        </button>
      </div>
    </div>
  );
}

/** The wallet has the gateway send payers back with this mark. Whether they paid is for the backend to say. */
const RETURN_MARK = { name: "payment", value: "sent" };
export const wasPaymentSent = () => new URLSearchParams(location.search).get(RETURN_MARK.name) === RETURN_MARK.value;

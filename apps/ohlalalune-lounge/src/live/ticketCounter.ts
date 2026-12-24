import {
  type AgreedPrice,
  type Director,
  type PaymentMethod,
  RefusedError,
  type TicketOrder,
  type TicketSale,
} from "@/api/director";

import { askUntil } from "./polling";
import { Store } from "./store";
import type { Wallet } from "./wallet";

export interface TicketCounterState {
  sale: TicketSale | null;
}

/** A little longer than the backend holds a place that is not paid. */
const SETTLEMENT = {
  points: { every: 500, within: 150_000 },
  card: { every: 1_500, within: 15 * 60_000 },
} satisfies Record<PaymentMethod, object>;
/** The gateway makes the page to pay on within a second, unless it has trouble. */
const FINDING_PAGE = { every: 500, within: 20_000 };
const SENDING = { every: 1_000, within: 10_000 };
/** Points are back within a second. A bank may take weeks, and nobody has to wait for it. */
const isSettled = ({ method, status }: TicketOrder) =>
  status !== "awaiting_payment" && (status !== "refunding" || method === "card");

/**
 * Buys and returns the ticket for one show. An order that is under way is found
 * again after the page was reloaded, because the backend remembers it.
 */
export class TicketCounter {
  readonly store = new Store<TicketCounterState>({ sale: null });
  private readonly leaving = new AbortController();
  /** The order that is being watched, once for everybody who asks. */
  private watched: { orderId: string; settled: Promise<TicketOrder> } | null = null;
  /** Raised by every step of an order, to recognise answers from before it. */
  private step = 0;

  constructor(
    private readonly showId: string,
    private readonly director: Director,
    private readonly wallet: Wallet,
  ) {}

  /** Resolves when the guest's order, if there is one, has come to an end. */
  async refresh(): Promise<TicketOrder | undefined> {
    const { step } = this;
    const sale = await this.director.readTicketSale(this.showId);
    if (step === this.step) this.store.change({ sale });
    const order = this.store.read().sale?.order;
    return order && !isSettled(order) ? this.follow(order) : order;
  }

  /** Stops asking. The order itself goes on without the page. */
  close(): void {
    this.leaving.abort();
  }

  /** With points it resolves when the ticket is paid, or not. A card is asked
   * for on another page: then it resolves as soon as that page is known. */
  async buy(method: PaymentMethod = "points"): Promise<TicketOrder | undefined> {
    const { sale } = this.store.read();
    const price = sale && agreedPrice(sale, method);
    if (!price) return undefined;
    // Sent again with the same identifier, an order is still one order.
    const orderId = crypto.randomUUID();
    const send = () => this.director.buyTicket(orderId, this.showId, price).catch(refusal);
    try {
      const answer = await askUntil(send, () => true, { ...SENDING, signal: this.leaving.signal });
      if (answer instanceof RefusedError) throw answer;
      return await (method === "card" ? this.findPage(answer) : this.follow(answer));
    } catch (error) {
      // Sold out or a new price: show what is true now, together with the reason.
      await this.refresh().catch(() => {});
      throw error;
    }
  }

  async giveBack(): Promise<TicketOrder | undefined> {
    const order = this.store.read().sale?.order;
    if (!order) return undefined;
    const returned = await this.director.returnTicket(order.orderId);
    this.holdOrder(returned);
    return this.follow(returned);
  }

  private async findPage(order: TicketOrder): Promise<TicketOrder> {
    this.holdOrder(order);
    const hasPage = ({ payUrl }: TicketOrder) => payUrl !== undefined;
    const found = await askUntil(
      () => this.director.readTicketOrder(order.orderId),
      (current) => hasPage(current) || isSettled(current),
      { ...FINDING_PAGE, signal: this.leaving.signal },
    );
    this.holdOrder(found);
    return found;
  }

  private follow(order: TicketOrder): Promise<TicketOrder> {
    if (this.watched?.orderId === order.orderId) return this.watched.settled;
    this.holdOrder(order);
    const settled = this.settle(order).finally(() => {
      if (this.watched?.settled === settled) this.watched = null;
    });
    this.watched = { orderId: order.orderId, settled };
    return settled;
  }

  private async settle(order: TicketOrder): Promise<TicketOrder> {
    const ask = async () => {
      const current = await this.director.readTicketOrder(order.orderId);
      // A newer order may have taken its place, for example from another tab.
      if (this.store.read().sale?.order?.orderId === current.orderId) this.holdOrder(current);
      return current;
    };
    const patience = { ...SETTLEMENT[order.method], signal: this.leaving.signal };
    const settled = isSettled(order) ? order : await askUntil(ask, isSettled, patience);
    await this.wallet.refresh();
    return settled;
  }

  private holdOrder(order: TicketOrder): void {
    this.step += 1;
    const { sale } = this.store.read();
    if (sale) this.store.change({ sale: { ...sale, order } });
  }
}

function agreedPrice({ pricePoints, priceVnd }: TicketSale, method: PaymentMethod): AgreedPrice | undefined {
  if (method === "points") return { pricePoints };
  return priceVnd === undefined ? undefined : { priceVnd };
}

/** A "no" is an answer; a lost connection or a broken server is worth asking again. */
function refusal(error: unknown): RefusedError {
  if (error instanceof RefusedError && error.status < 500) return error;
  throw error;
}

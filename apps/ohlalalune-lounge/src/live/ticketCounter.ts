import { type Director, RefusedError, type TicketOrder, type TicketSale } from "@/api/director";

import { askUntil } from "./polling";
import { Store } from "./store";
import type { Wallet } from "./wallet";

export interface TicketCounterState {
  sale: TicketSale | null;
}

/** A little longer than the backend holds a place that is not paid. */
const SETTLEMENT = { every: 500, within: 150_000 };
const SENDING = { every: 1_000, within: 10_000 };
const isSettled = ({ status }: TicketOrder) => status !== "awaiting_payment" && status !== "refunding";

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

  async buy(): Promise<TicketOrder | undefined> {
    const { sale } = this.store.read();
    if (!sale) return undefined;
    // Sent again with the same identifier, an order is still one order.
    const orderId = crypto.randomUUID();
    const send = () => this.director.buyTicket(orderId, this.showId, sale.pricePoints).catch(refusal);
    try {
      const answer = await askUntil(send, () => true, { ...SENDING, signal: this.leaving.signal });
      if (answer instanceof RefusedError) throw answer;
      return await this.follow(answer);
    } catch (error) {
      // Sold out or a new price: show what is true now, together with the reason.
      await this.refresh().catch(() => {});
      throw error;
    }
  }

  async giveBack(): Promise<TicketOrder | undefined> {
    const order = this.store.read().sale?.order;
    return order && this.follow(await this.director.returnTicket(order.orderId));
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
    const ask = () => this.director.readTicketOrder(order.orderId);
    const settled = isSettled(order) ? order : await askUntil(ask, isSettled, { ...SETTLEMENT, signal: this.leaving.signal });
    // A newer order may have taken its place, for example from another tab.
    if (this.store.read().sale?.order?.orderId === settled.orderId) this.holdOrder(settled);
    await this.wallet.refresh();
    return settled;
  }

  private holdOrder(order: TicketOrder): void {
    this.step += 1;
    const { sale } = this.store.read();
    if (sale) this.store.change({ sale: { ...sale, order } });
  }
}

/** A "no" is an answer; a lost connection or a broken server is worth asking again. */
function refusal(error: unknown): RefusedError {
  if (error instanceof RefusedError && error.status < 500) return error;
  throw error;
}

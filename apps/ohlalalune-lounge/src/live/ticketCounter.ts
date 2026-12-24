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

  constructor(
    private readonly showId: string,
    private readonly director: Director,
    private readonly wallet: Wallet,
  ) {}

  /** Resolves when the guest's order, if there is one, has come to an end. */
  async refresh(): Promise<TicketOrder | undefined> {
    const sale = await this.director.readTicketSale(this.showId);
    this.store.change({ sale });
    return sale.order && !isSettled(sale.order) ? this.follow(sale.order) : sale.order;
  }

  async buy(): Promise<TicketOrder | undefined> {
    const { sale } = this.store.read();
    if (!sale) return undefined;
    // Sent again with the same identifier, an order is still one order.
    const orderId = crypto.randomUUID();
    const send = () => this.director.buyTicket(orderId, this.showId, sale.pricePoints).catch(refusal);
    try {
      const answer = await askUntil(send, () => true, SENDING);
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

  private async follow(order: TicketOrder): Promise<TicketOrder> {
    this.holdOrder(order);
    const settled = isSettled(order)
      ? order
      : await askUntil(() => this.director.readTicketOrder(order.orderId), isSettled, SETTLEMENT);
    this.holdOrder(settled);
    await this.wallet.refresh();
    return settled;
  }

  private holdOrder(order: TicketOrder): void {
    const { sale } = this.store.read();
    if (sale) this.store.change({ sale: { ...sale, order } });
  }
}

/** A "no" is an answer; a lost connection or a broken server is worth asking again. */
function refusal(error: unknown): RefusedError {
  if (error instanceof RefusedError && error.status < 500) return error;
  throw error;
}

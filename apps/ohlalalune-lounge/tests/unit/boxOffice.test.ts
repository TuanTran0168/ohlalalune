import { afterEach, beforeEach, expect, test, vi } from "vitest";

import { type AgreedPrice, type Director, RefusedError, type TicketOrder, type TicketSale } from "@/api/director";
import { TicketCounter } from "@/live/ticketCounter";
import { Wallet } from "@/live/wallet";

const SHOW_ID = "show";
const SALE: TicketSale = { pricePoints: 40, capacity: 10, remaining: 3, isOpen: true };

/** A box office that answers a moment later, like the real one. */
class PretendedOffice {
  points = 100;
  readonly sent: string[] = [];
  order: TicketOrder | undefined;
  sale = SALE;
  asked = 0;
  readonly agreed: AgreedPrice[] = [];
  payUrl: string | undefined;
  lostAnswers = 0;
  refusal: RefusedError | null = null;
  outcome: TicketOrder["status"] = "issued";

  readonly director = {
    readWallet: async () => ({ points: this.points, hasWelcomeGift: true }),
    readTicketSale: async () => ({ ...this.sale, ...(this.order && { order: this.order }) }),
    buyTicket: async (orderId: string, showId: string, price: AgreedPrice) => {
      this.sent.push(orderId);
      if (this.refusal) throw this.refusal;
      const method = "priceVnd" in price ? "card" : "points";
      this.agreed.push(price);
      this.order = { orderId, showId, pricePoints: SALE.pricePoints, method, status: "awaiting_payment", isAdmitted: false };
      if (this.sent.length <= this.lostAnswers) throw new TypeError("the connection was lost");
      return this.order;
    },
    readTicketOrder: async () => {
      this.asked += 1;
      if (this.order && this.payUrl) this.order = { ...this.order, payUrl: this.payUrl };
      if (this.order && this.asked >= 3) this.order = { ...this.order, status: this.outcome };
      return this.order;
    },
    returnTicket: async () => {
      this.asked = 0;
      this.outcome = "refunded";
      if (this.order) this.order = { ...this.order, status: "refunding" };
      return this.order;
    },
  } as unknown as Director;
  readonly wallet = new Wallet(this.director);
  readonly counter = new TicketCounter(SHOW_ID, this.director, this.wallet);
}

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

async function finish<Result>(work: Promise<Result>): Promise<Result> {
  const settled = work.then(
    (value) => ({ value }),
    (error: unknown) => ({ error }),
  );
  await vi.runAllTimersAsync();
  const result = await settled;
  if ("error" in result) throw result.error;
  return result.value;
}

test("a ticket is bought, followed until it is paid, and returned", async () => {
  const office = new PretendedOffice();
  await office.counter.refresh();
  expect(await finish(office.counter.buy())).toMatchObject({ status: "issued" });
  expect(office.asked).toBe(3);
  expect(office.counter.store.read().sale?.order?.status).toBe("issued");
  expect(await finish(office.counter.giveBack())).toMatchObject({ status: "refunded" });
});

test("a card is asked for on another page, and the order is followed afterwards", async () => {
  const office = new PretendedOffice();
  office.sale = { ...SALE, priceVnd: 120_000 };
  office.payUrl = "https://pay.example/1";
  await office.counter.refresh();
  expect(await finish(office.counter.buy("card"))).toMatchObject({ status: "awaiting_payment", payUrl: "https://pay.example/1" });
  expect(office.agreed).toEqual([{ priceVnd: 120_000 }]);
  expect(await finish(office.counter.refresh())).toMatchObject({ status: "issued" });
});

test("a card is not taken where the sale has no price for it", async () => {
  const office = new PretendedOffice();
  await office.counter.refresh();
  expect(await finish(office.counter.buy("card"))).toBeUndefined();
  expect(office.sent).toHaveLength(0);
});

test("an answer that got lost does not buy a second ticket", async () => {
  const office = new PretendedOffice();
  office.lostAnswers = 2;
  await office.counter.refresh();
  await finish(office.counter.buy());
  expect(office.sent).toHaveLength(3);
  expect(new Set(office.sent).size).toBe(1);
});

test("a refusal is not repeated, and the counter shows what is true now", async () => {
  const office = new PretendedOffice();
  await office.counter.refresh();
  office.refusal = new RefusedError(409, "price_changed");
  office.sale = { ...SALE, pricePoints: 60 };
  await expect(finish(office.counter.buy())).rejects.toMatchObject({ code: "price_changed" });
  expect(office.sent).toHaveLength(1);
  expect(office.counter.store.read().sale?.pricePoints).toBe(60);
});

test("an order that was under way is found again after a reload", async () => {
  const office = new PretendedOffice();
  office.order = {
    orderId: "earlier",
    showId: SHOW_ID,
    pricePoints: 40,
    method: "points",
    status: "awaiting_payment",
    isAdmitted: false,
  };
  expect(await finish(office.counter.refresh())).toMatchObject({ orderId: "earlier", status: "issued" });
});

test("everybody who asks waits for the same answers", async () => {
  const office = new PretendedOffice();
  office.order = {
    orderId: "earlier",
    showId: SHOW_ID,
    pricePoints: 40,
    method: "points",
    status: "awaiting_payment",
    isAdmitted: false,
  };
  const waiting = Promise.all([office.counter.refresh(), office.counter.refresh(), office.counter.refresh()]);
  expect(await finish(waiting)).toHaveLength(3);
  expect(office.asked).toBe(3);
});

test("a page that was left asks no more", async () => {
  const office = new PretendedOffice();
  office.outcome = "awaiting_payment";
  await office.counter.refresh();
  const buying = finish(office.counter.buy());
  office.counter.close();
  await expect(buying).rejects.toMatchObject({ name: "AbortError" });
  expect(office.asked).toBeLessThan(3);
});

test("the gift is taken once, and waited for", async () => {
  let points = 0;
  let isStranger = true;
  const takeWelcomeGift = vi.fn(async () => {
    setTimeout(() => (points = 100), 1_200);
  });
  const wallet = new Wallet({
    readWallet: async () => {
      if (isStranger) throw new RefusedError(401, "no_session");
      return { points, hasWelcomeGift: points > 0 };
    },
    openGuestSession: async () => {
      isStranger = false;
    },
    takeWelcomeGift,
  } as unknown as Director);
  await wallet.refresh();
  expect(wallet.store.read().isStranger).toBe(true);
  await finish(wallet.welcome("An"));
  await finish(wallet.welcome("An"));
  expect(wallet.store.read()).toMatchObject({ points: 100, isStranger: false });
  expect(takeWelcomeGift).toHaveBeenCalledTimes(1);
});

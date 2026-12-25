// Sells evenings for card payments while the gateway and the services fail, and
// then compares the books. Usage: node tools/chaos/card-payments.mjs
//
// It needs the pretended gateway of the local stack, not Stripe's sandbox.
//
// 1. No notification arrives: payments are found anyway.
// 2. A guest changes their mind and pays all the same: the money goes back.
// 3. The wallet is dead while somebody buys: the order waits.
// 4. The show is cancelled, then the Directors die and the gateway is down:
//    everybody is paid back once, and a refund that failed reaches the staff.

import { randomUUID } from "node:crypto";
import { callApi, check, compose, docker, finish, signIn, sleep, waitFor } from "./stack.mjs";

const GATEWAY = process.env.GATEWAY_ADDRESS ?? "http://localhost:42400";
const PRICE_VND = 120_000;
const PLACES = 8;
const CROWD = 12;
const STARTS_IN_MILLISECONDS = 15 * 60_000;
const QUICKLY = 15_000;
const EVENTUALLY = 60_000;
const WALLETS = ["wallet-1", "wallet-2"];
const DIRECTORS = ["director-1", "director-2"];

async function makeTrouble(trouble = {}) {
  const response = await fetch(`${GATEWAY}/trouble`, { method: "PUT", body: JSON.stringify(trouble) });
  if (!response.ok) throw new Error(`the pretended gateway answers ${response.status}`);
}

async function schedule(staff, capacity) {
  const body = {
    programmeKey: "velvet-night",
    startsAtMilliseconds: Date.now() + STARTS_IN_MILLISECONDS,
    ticketSale: { pricePoints: 40, priceVnd: PRICE_VND, capacity, isOpen: true },
  };
  return (await callApi("POST", "/api/v1/staff/shows", { body, cookie: staff })).data.showId;
}

async function arrive(number) {
  const { cookie } = await callApi("POST", "/api/v1/guest-sessions", { body: { displayName: `Khách ${number}` } });
  return { cookie };
}

const order = async (guest, method = "GET", body) =>
  (await callApi(method, `/api/v1/ticket-orders/${guest.orderId}`, { cookie: guest.cookie, body })).data;

async function buy(guest, showId) {
  guest.orderId = randomUUID();
  try {
    await order(guest, "PUT", { showId, priceVnd: PRICE_VND });
    return "accepted";
  } catch (problem) {
    delete guest.orderId;
    return problem.message.includes("sold_out") ? "sold_out" : problem.message;
  }
}

/** Waits for the page of the gateway, which a guest would be sent to. */
const findPages = (guests) =>
  waitFor(async () => {
    for (const guest of guests) guest.payUrl ??= (await order(guest)).payUrl;
    return guests.every((guest) => guest.payUrl);
  }, QUICKLY);

const pay = (guest, card = "good") =>
  fetch(guest.payUrl, { method: "POST", body: new URLSearchParams({ card }), redirect: "manual" });

const haveAll = async (guests, status) =>
  (await Promise.all(guests.map((guest) => order(guest)))).every((current) => current.status === status);
const become = (guests, status, within) => waitFor(() => haveAll(guests, status).catch(() => false), within);

/** What the audit says about the payments of this rehearsal. The pretended
 * gateway forgets everything when it stops, so older ones may be unknown to it. */
async function auditOf(guests) {
  const { stdout } = await compose("exec", "-T", "wallet-1", "go", "run", "./cmd/payment-audit").catch((problem) => problem);
  const [summary = "no answer", ...differences] = stdout.trim().split("\n");
  const ours = differences.filter((line) => guests.some((guest) => line.startsWith(guest.orderId)));
  return { isRight: summary.includes("compared") && ours.length === 0, text: [summary, ...ours].join("; ") };
}

async function rehearse() {
  await makeTrouble();
  const staff = await signIn();
  const crowd = await Promise.all(Array.from({ length: CROWD }, (_, number) => arrive(number)));
  const evening = await schedule(staff, PLACES);
  const answers = await Promise.all(crowd.map((guest) => buy(guest, evening)));
  const buyers = crowd.filter((guest) => guest.orderId);
  check(
    buyers.length === PLACES && answers.filter((answer) => answer === "sold_out").length === CROWD - PLACES,
    `${buyers.length} of ${CROWD} hold a place while they pay`,
  );
  check(await findPages(buyers), "each of them is given a page to pay on");
  const [undecided, unlucky, ...payers] = buyers;

  await makeTrouble({ losesNotifications: true });
  await Promise.all([...payers.map((guest) => pay(guest)), pay(unlucky, "no_refunds")]);
  check(await become([...payers, unlucky], "issued", EVENTUALLY), "every notification is lost, and everybody who paid has a ticket");

  // The guest gives up here, but the gateway does not hear of it before they pay there.
  await makeTrouble({ isDown: true });
  check((await order(undecided, "DELETE")).status === "withdrawn", "an order that is not paid can be given up");
  await pay(undecided);
  await makeTrouble();
  check(await become([undecided], "refunded", EVENTUALLY), "whoever pays after giving up gets the money back");

  const second = await schedule(staff, 1);
  const late = crowd.find((guest) => !guest.orderId);
  await docker("kill", ...WALLETS);
  await buy(late, second);
  await sleep(1_000);
  check((await order(late)).status === "awaiting_payment", "without the wallet an order waits");
  await docker("start", ...WALLETS);
  check(await waitFor(() => findPages([late]), EVENTUALLY), "the wallet returns with the page to pay on");
  await pay(late);
  check(await become([late], "issued", QUICKLY), "and the ticket is paid");

  await makeTrouble({ isDown: true });
  await callApi("POST", `/api/v1/staff/shows/${evening}/cancellation`, { cookie: staff });
  await waitFor(async () => (await order(payers[0])).status === "refunding", QUICKLY);
  await docker("kill", ...DIRECTORS);
  await docker("start", ...DIRECTORS);
  await makeTrouble({ losesNotifications: true });
  check(await become(payers, "refunded", EVENTUALLY), "the show is cancelled, the gateway is down, the Directors die, and everybody is paid back");
  check(await become([unlucky], "refund_failed", EVENTUALLY), "a refund that the bank rejects later is noticed, even without a notification");

  const listed = async () => {
    const { data } = await callApi("GET", "/api/v1/staff/failed-refunds", { cookie: staff });
    return data.failedRefunds.some((failed) => failed.orderId === unlucky.orderId);
  };
  check(await listed(), "the staff sees it");
  await callApi("POST", `/api/v1/staff/failed-refunds/${unlucky.orderId}/repayment`, { cookie: staff });
  check(!(await listed()), "and settles it by hand");

  const { data } = await callApi("GET", "/api/v1/staff/shows", { cookie: staff });
  const saleOf = (showId) => data.shows.find((show) => show.showId === showId).ticketSale;
  check(saleOf(evening).held === 0 && saleOf(second).held === 1, "the places are counted right");
  const audit = await auditOf([...buyers, late]);
  check(audit.isRight, `the books agree: ${audit.text}`);
  await callApi("POST", `/api/v1/staff/shows/${second}/cancellation`, { cookie: staff });
}

await rehearse().finally(async () => {
  await makeTrouble().catch(() => {});
  await docker("start", ...WALLETS, ...DIRECTORS);
});
finish();

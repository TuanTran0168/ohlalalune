// Sells a small evening to a crowd while services are killed, cancels it, and
// then counts every point. Usage: node tools/chaos/box-office.mjs
//
// 1. Everybody buys at once: exactly as many tickets as there are places.
// 2. The wallet is killed with orders on their way: they are finished later.
// 3. The Directors are killed while tickets are paid back: nobody loses a point.

import { randomUUID } from "node:crypto";
import { callApi, check, compose, docker, finish, sleep, stageManager, waitFor } from "./stack.mjs";

const CROWD = 60;
const PLACES = 40;
const PRICE = 40;
const WELCOME_POINTS = 100;
const LATE_BUYERS = 5;
const STARTS_IN_MILLISECONDS = 30 * 60_000;
const SETTLED_WITHIN_MILLISECONDS = 15_000;
const REFUNDED_WITHIN_MILLISECONDS = 60_000;
const WALLETS = ["wallet-1", "wallet-2"];
const DIRECTORS = ["director-1", "director-2"];

/** A new account for every rehearsal. Its password is never printed. */
async function signIn() {
  const username = `rehearsal-${Date.now()}`;
  const { stdout } = await stageManager("create-staff", "--username", username, "--role", "manager");
  const password = stdout.match(/^password\s+(\S+)$/m)[1];
  const { cookie } = await callApi("POST", "/api/v1/staff/session", { body: { username, password } });
  return cookie;
}

async function schedule(staff, capacity) {
  const body = {
    programmeKey: "velvet-night",
    startsAtMilliseconds: Date.now() + STARTS_IN_MILLISECONDS,
    ticketSale: { pricePoints: PRICE, capacity, isOpen: true },
  };
  return (await callApi("POST", "/api/v1/staff/shows", { body, cookie: staff })).data.showId;
}

const wallet = async (cookie) => (await callApi("GET", "/api/v1/wallet", { cookie })).data;

async function arrive(number) {
  const { cookie } = await callApi("POST", "/api/v1/guest-sessions", { body: { displayName: `Khách ${number}` } });
  await callApi("POST", "/api/v1/wallet/welcome-gift", { cookie });
  return { cookie };
}

/** Buys like the lounge does, and remembers how long it took. */
async function buy(guest, showId) {
  guest.orderId = randomUUID();
  guest.orderedAt = Date.now();
  try {
    await callApi("PUT", `/api/v1/ticket-orders/${guest.orderId}`, { body: { showId, pricePoints: PRICE }, cookie: guest.cookie });
    return "accepted";
  } catch (problem) {
    delete guest.orderId;
    return problem.message.includes("sold_out") ? "sold_out" : problem.message;
  }
}

async function statusOf(guest) {
  const { data } = await callApi("GET", `/api/v1/ticket-orders/${guest.orderId}`, { cookie: guest.cookie });
  if (data.status === "issued") guest.issuedAt ??= Date.now();
  return data.status;
}

async function haveAll(guests, status) {
  return (await Promise.all(guests.map(statusOf))).every((current) => current === status);
}

async function haveAllPoints(guests, points) {
  return (await Promise.all(guests.map((guest) => wallet(guest.cookie)))).every((current) => current.points === points);
}

const count = (values, wanted) => values.filter((value) => value === wanted).length;

async function rehearse() {
  const staff = await signIn();
  const crowd = await Promise.all(Array.from({ length: CROWD }, (_, number) => arrive(number)));
  check(await waitFor(() => haveAllPoints(crowd, WELCOME_POINTS), SETTLED_WITHIN_MILLISECONDS), `${CROWD} guests have ${WELCOME_POINTS} points`);

  const evening = await schedule(staff, PLACES);
  const answers = await Promise.all(crowd.map((guest) => buy(guest, evening)));
  const buyers = crowd.filter((guest) => guest.orderId);
  check(
    count(answers, "accepted") === PLACES && count(answers, "sold_out") === CROWD - PLACES,
    `${count(answers, "accepted")} bought and ${count(answers, "sold_out")} were told it is sold out`,
  );
  check(await waitFor(() => haveAll(buyers, "issued"), SETTLED_WITHIN_MILLISECONDS), "all of them have their ticket");
  const slowest = Math.max(...buyers.map((guest) => guest.issuedAt - guest.orderedAt));
  console.log(`     the slowest ticket took ${slowest} ms`);
  const refused = await callApi("POST", `/api/v1/shows/${evening}/admissions`, { cookie: crowd.find((guest) => !guest.orderId).cookie }).catch((problem) => problem);
  check(refused.message?.includes("ticket_required"), "without a ticket nobody comes in");
  await callApi("POST", `/api/v1/shows/${evening}/admissions`, { cookie: buyers[0].cookie });
  const torn = await callApi("DELETE", `/api/v1/ticket-orders/${buyers[0].orderId}`, { cookie: buyers[0].cookie }).catch((problem) => problem);
  check(torn.message?.includes("ticket_torn"), "a ticket that was used cannot be returned");

  const second = await schedule(staff, LATE_BUYERS);
  await docker("kill", ...WALLETS);
  const late = crowd.filter((guest) => !guest.orderId).slice(0, LATE_BUYERS);
  await Promise.all(late.map((guest) => buy(guest, second)));
  await sleep(1_000);
  check(await haveAll(late, "awaiting_payment"), "without the wallet orders wait, and are not lost");
  await docker("start", ...WALLETS);
  check(await waitFor(() => haveAll(late, "issued"), REFUNDED_WITHIN_MILLISECONDS), "the wallet returns and all of them are paid");

  await callApi("POST", `/api/v1/staff/shows/${evening}/cancellation`, { cookie: staff });
  await waitFor(async () => (await statusOf(buyers[0])) !== "issued", 10_000);
  await docker("kill", ...DIRECTORS);
  await docker("start", ...DIRECTORS);
  const isRefunded = () => haveAll(buyers, "refunded").catch(() => false);
  check(await waitFor(isRefunded, REFUNDED_WITHIN_MILLISECONDS), "the show is cancelled, the Directors die, and every ticket is paid back");
  check(await haveAllPoints(buyers, WELCOME_POINTS), "everybody has all their points again");
  check(await haveAllPoints(late, WELCOME_POINTS - PRICE), "the other evening was paid exactly once");

  const { data } = await callApi("GET", "/api/v1/staff/shows", { cookie: staff });
  const saleOf = (showId) => data.shows.find((show) => show.showId === showId).ticketSale;
  check(saleOf(evening).held === 0 && saleOf(second).held === LATE_BUYERS, "the places are counted right");
  const audit = await compose("exec", "-T", "wallet-1", "go", "run", "./cmd/ledger-audit").then(({ stdout }) => stdout.trim(), (problem) => problem);
  check(typeof audit === "string", `the ledger adds up: ${audit.message ?? audit}`);
  await callApi("POST", `/api/v1/staff/shows/${second}/cancellation`, { cookie: staff });
}

await rehearse().finally(() => docker("start", ...WALLETS, ...DIRECTORS));
finish();

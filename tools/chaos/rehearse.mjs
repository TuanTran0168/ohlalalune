// Breaks the local stack during a one-minute show and checks that the guests
// hardly notice. Usage: node tools/chaos/rehearse.mjs
//
// 1. Both Directors are killed: every cue must still arrive on time.
// 2. The Directors return: a skipped song must reach everybody.
// 3. One Realtime instance is restarted: its guests move to the other one.

import { execFile } from "node:child_process";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const ADDRESS = process.env.LOUNGE_ADDRESS ?? "http://localhost:42300";
const GUEST_COUNT = 24;
const STARTS_IN_SECONDS = 15;
const LARGEST_LATENESS_MILLISECONDS = 100;
const RECONNECT_WITHIN_MILLISECONDS = 15_000;
const STAGE_MANAGER = ["exec", "-T", "director-1", "go", "run", "./cmd/stage-manager"];

const run = promisify(execFile);
const sleep = (milliseconds) => new Promise((done) => setTimeout(done, milliseconds));
const compose = (...parameters) =>
  run("docker", ["compose", "--env-file", ".env.local", "-f", "docker-compose-local.yaml", ...parameters], { cwd: ROOT });
/** Straight to Docker: Compose would also run the build and the preparation again. */
const docker = (command, ...services) =>
  run("docker", [command, ...services.map((service) => `ohlalalune-local-${service}-1`)]);

const problems = [];
function check(isTrue, text) {
  console.log(`${isTrue ? "ok  " : "FAIL"} ${text}`);
  if (!isTrue) problems.push(text);
}

async function callApi(method, path, { body, cookie } = {}) {
  const headers = { "Content-Type": "application/json", Origin: ADDRESS, ...(cookie && { Cookie: cookie }) };
  const response = await fetch(ADDRESS + path, { method, headers, body: body && JSON.stringify(body) });
  if (!response.ok) throw new Error(`${method} ${path}: ${response.status} ${await response.text()}`);
  return { data: await response.json(), cookie: response.headers.get("set-cookie")?.split(";")[0] };
}

class Guest {
  cues = new Map();
  welcomes = [];
  disconnections = 0;
  /** When and why each connection ended, to explain a failure. */
  endings = [];
  refusals = 0;

  constructor(showId, cookie) {
    this.showId = showId;
    this.cookie = cookie;
  }

  static async arrive(showId, number) {
    const body = { displayName: `Khách ${number}` };
    const { cookie } = await callApi("POST", "/api/v1/guest-sessions", { body });
    const guest = new Guest(showId, cookie);
    await guest.connect();
    return guest;
  }

  async connect() {
    const path = `/api/v1/shows/${this.showId}/admissions`;
    const { data } = await callApi("POST", path, { cookie: this.cookie });
    const socket = new WebSocket(`${ADDRESS.replace("http", "ws")}/live`);
    this.socket = socket;
    // A browser always reports `close`; Node only reports `error` for a refusal.
    let isOver = false;
    const end = ({ code, reason } = {}) => {
      if (!isOver && !this.isLeaving) {
        this.endings.push({ at: Date.now(), code, reason });
        this.reconnect();
      }
      isOver = true;
    };
    this.socket.onopen = () =>
      this.socket.send(JSON.stringify({ type: "authenticate", data: { admissionToken: data.admissionToken } }));
    this.socket.onmessage = (event) => this.receive(JSON.parse(event.data));
    socket.onclose = end;
    socket.onerror = () => {
      this.refusals += 1;
      end();
    };
  }

  receive({ type, data }) {
    if (type === "welcome") {
      this.welcomes.push(Date.now());
      this.failures = 0;
    }
    if (type === "stage_cue") this.cues.set(data.order.join("."), { receivedAt: Date.now(), cue: data });
    if (type === "reconnect_soon") setTimeout(() => this.socket.close(), data.afterMilliseconds);
  }

  /** Waits a little longer after every failure, like the lounge does. */
  async reconnect() {
    this.disconnections += 1;
    this.failures = this.failures ?? 0;
    await sleep((0.5 + Math.random() / 2) * Math.min(500 * 2 ** this.failures, 5_000));
    this.failures += 1;
    await this.connect().catch((error) => {
      this.lastError = error.message;
      return this.reconnect();
    });
  }

  leave() {
    this.isLeaving = true;
    this.socket.close();
  }
}

/** Every cue the guests should have seen in this period, and the worst delay. */
function judge(guests, revision, segments) {
  let missing = 0;
  let worst = 0;
  for (const guest of guests) {
    for (const segment of segments) {
      const seen = guest.cues.get(`${revision}.0.${segment}`);
      if (!seen) missing += 1;
      else worst = Math.max(worst, seen.receivedAt - seen.cue.current.startsAtMilliseconds);
    }
  }
  return { missing, worst };
}

const isApiAlive = () => callApi("GET", "/api/v1/shows").then(() => true, () => false);

async function waitFor(condition, within) {
  const deadline = Date.now() + within;
  while (Date.now() < deadline) {
    if (await condition()) return true;
    await sleep(100);
  }
  return false;
}

async function rehearse() {
  await compose(...STAGE_MANAGER, "import-programme", "--starts-in", `${STARTS_IN_SECONDS}s`, "/workspace/tools/chaos/rehearsal.yaml");
  const { data } = await callApi("GET", "/api/v1/shows");
  const show = data.shows
    .filter((candidate) => candidate.title === "Buổi diễn tập")
    .reduce((latest, candidate) => (candidate.startsAtMilliseconds > latest.startsAtMilliseconds ? candidate : latest));
  const clockError = Date.now() - data.serverTimeMilliseconds;
  console.log(`show ${show.showId}, clocks differ by at most ${clockError} ms`);

  const guests = [];
  for (let number = 1; number <= GUEST_COUNT; number += 1) guests.push(await Guest.arrive(show.showId, number));
  check(await waitFor(() => guests.every((guest) => guest.welcomes.length === 1), 5_000), `${GUEST_COUNT} guests are inside`);
  const until = (seconds) => sleep(show.startsAtMilliseconds + seconds * 1_000 - Date.now());

  await until(-1);
  await docker("kill", "director-1", "director-2");
  check(!(await isApiAlive()), "both Directors are gone");
  await until(21); // blackout, walk-on, first song, interlude
  const alone = judge(guests, 1, [0, 1, 2, 3]);
  check(alone.missing === 0, `no cue is missing without a Director (${alone.missing} missing)`);
  check(alone.worst <= LARGEST_LATENESS_MILLISECONDS, `the latest cue was ${alone.worst} ms late`);

  await docker("start", "director-1", "director-2");
  check(await waitFor(isApiAlive, 60_000), "the Directors are back");
  // Refused during the last seconds of a segment, so it may take a second try.
  const skip = () => compose(...STAGE_MANAGER, "skip-segment", "--show", show.showId).then(() => true, () => false);
  check(await waitFor(skip, 10_000), "the stage manager skips a segment");
  const heardSkip = () => guests.every((guest) => [...guest.cues.keys()].some((order) => order.startsWith("2.")));
  check(await waitFor(heardSkip, 10_000), "everybody heard about the skipped segment");

  const restartedAt = Date.now();
  await docker("restart", "realtime-1");
  const moved = guests.filter((guest) => guest.disconnections > 0);
  check(moved.length > 0 && moved.length < guests.length, `${moved.length} guests were on the restarted instance`);
  const areBack = () => moved.every((guest) => guest.welcomes.at(-1) > restartedAt);
  check(await waitFor(areBack, RECONNECT_WITHIN_MILLISECONDS), "all of them are back in the room");
  check(moved.every((guest) => guest.refusals === 0), "nobody was turned away on the way");
  for (const { at, code, reason } of guests.flatMap((guest) => guest.endings).filter((ending) => ending.at < restartedAt)) {
    console.log(`     lost ${((restartedAt - at) / 1_000).toFixed(1)} s before the restart: ${code} ${reason}`);
  }
  for (const reason of new Set(moved.map((guest) => guest.lastError).filter(Boolean))) console.log(`     refused once: ${reason}`);
  check(guests.every((guest) => guest.socket.readyState === WebSocket.OPEN), "everybody is connected");
  guests.forEach((guest) => guest.leave());
}

await rehearse().finally(() => docker("start", "director-1", "director-2", "realtime-1", "realtime-2"));
if (problems.length > 0) process.exitCode = 1;

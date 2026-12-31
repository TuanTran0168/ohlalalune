# ohlalalune

A live music lounge (*phòng trà*) for people who are far away. You walk in from
the street, sit down at a table, the lights go out, and a singer comes on stage.
Everybody in the room hears the same moment of the same song.

[![A visit: the ticket is torn, the singer sings with the band, a guest claps, raises a glass, chats, walks to another room, and the staff choose another band](docs/images/visit.webp)](docs/images/visit.mp4)

Everything in the film is drawn by the browser, and the singer is fictional. Press it for a sharper version.

- **Music** from YouTube, from recordings the house uploads, or from a small band played by the browser.
- **Rooms that never close.** One of them follows the hour: folk songs in the morning, jazz at night.
- **Eleven places,** six bands and six costumes. The staff put them together and see the stage at once.
- **A room that reacts.** Clap, light your phone, throw flowers, raise a glass, share a table, chat and talk.
- **Whole evenings.** Buy a ticket with points, ask for a song, call the singer back, and live through the night again later.
- **News when you are away.** A reminder two hours before, a place that is free again, a cancelled evening: on the site and, if you ask for it, by mail.
- **An office for the staff** to upload recordings, compose evenings and sell tickets.

## Architecture

![Five layers. App: the guest lounge and the staff office. Entry: Caddy. Service: Director, Realtime, Wallet, Media, with LiveKit beside them. Message: Kafka. Database: one storage for each service](docs/images/architecture.svg)

Solid lines are calls and messages, dashed lines are a service and its own storage.
Two lines are left out: the Director keeps its rate limits in Redis, and signs
uploads so that browsers send files straight to the object store.

| Layer | Part | Its job | If it dies |
|---|---|---|---|
| **App** | [Lounge and office](apps/ohlalalune-lounge/README.md), Next.js | Draws, plays and reports. Decides nothing | Only that guest is affected |
| **Entry** | [Caddy](infra/README.md) | One address, so cookies stay first-party | Nobody gets in |
| **Service** | [Director](services/director-service/README.md), Go | Decides: shows, tables, tickets, the office | The show goes on, nothing can be changed |
| | [Realtime](services/realtime-service/README.md), Rust | Tells every guest at the same moment | Guests move to another instance, the music plays on |
| | [Wallet](services/wallet-service/README.md), Go | Moves points, each order exactly once | Orders wait and are finished later |
| | [Media](services/media-service/README.md), Go, ffmpeg | Makes recordings playable everywhere | New recordings wait |
| **Message** | Kafka | Carries state and events between services | Changes wait in the database |
| **Database** | PostgreSQL × 2, Redis, S3 | Each service has its own, nobody reads the tables of another | Its service waits |

Inside, every service has the same four layers, and linters fail the build when
a dependency points outwards:

```mermaid
flowchart LR
  bootstrap["<b>bootstrap</b><br/>starts and connects"] --> adapters["<b>adapters</b><br/>HTTP, WebSocket,<br/>SQL, Kafka, Redis"] --> application["<b>application</b><br/>use cases, and the<br/>ports they need"] --> domain["<b>domain</b><br/>rules only,<br/>no input or output"]
```

## How it works

**The server directs, it does not stream.** Sound and picture go straight from
YouTube or the object store to the browser. The backend only says what is on
stage now, and everybody follows the same clock.

**1. A song is changed, and the whole room follows.** The change and its message
are one transaction (outbox), so neither exists without the other. The message
holds the whole timeline and the highest revision wins: lost, late or repeated
messages do no harm.

```mermaid
sequenceDiagram
  participant D as Director
  participant P as PostgreSQL
  participant K as Kafka
  participant R as Realtime × N
  participant B as Every browser
  D->>P: new timeline + message, one transaction
  D->>K: the whole timeline, revision 8
  K->>R: the whole timeline, revision 8
  R->>R: compute the cue from the timeline and the clock
  R->>B: what plays now, what comes next, the lights
  B->>R: where my song is
  R->>B: you are 2 seconds behind, jump here
```

**2. Thousands clap at once.** Each instance counts its own guests and sends the
others four small messages a second, however many hands there are.

```mermaid
sequenceDiagram
  participant B as Guests here
  participant R1 as Realtime 1
  participant X as Redis
  participant R2 as Realtime 2
  participant O as Guests there
  B->>R1: clap, clap, clap
  R1->>R1: count for 250 ms
  R1->>X: one message with the sum
  X->>R2: the same message
  R2->>O: how loud, how many lights, how many flowers
```

**3. A ticket is bought.** The place and the points live in two databases, so no
transaction covers both. A saga does: every step is saved, and can be repeated or
taken back.

```mermaid
sequenceDiagram
  participant B as Browser
  participant D as Director
  participant K as Kafka
  participant W as Wallet
  B->>D: buy, with an order number the browser chose
  D->>D: hold a place + "charge", one transaction
  D->>K: charge this order
  K->>W: charge this order
  W->>W: ledger + answer, one transaction
  W->>K: paid, or not enough points
  K->>D: paid, or not enough points
  D->>D: issue the ticket, or free the place
  Note over D,W: No answer in time: the place is freed, and points taken too late are given back
```

More of the same: [uploading a recording](services/media-service/README.md),
[everything that can go wrong with a ticket](services/wallet-service/README.md#buying-a-ticket),
and the [system design](agent-system/plans/architecture/system-design.md) with the
reasons (Vietnamese).

## Measured

5,000 guests in one room, everything on one laptop ([full report](tools/load-test/latest-report.md)):

| | Goal | Measured |
|---|---|---|
| Connections lost | 0 | 0 |
| A raised glass seen by others, p95 | 600 ms | 478 ms |
| A skipped song reaching everybody, p99 | 2 s | 106 ms |
| All 5,000 back after losing the network | 30 s | 1.6 s; 5.8 s in the run before |

The same crowd in ten rooms at once, 500 of them changing rooms every few seconds, meets the same
goals in the slowest room ([report](tools/load-test/parallel-rooms-report.md)).

## Run it

You need Docker. The first start compiles everything and takes a few minutes.

```sh
./run.sh local-up      # PowerShell: .\run local-up
```

Then open <http://localhost:42300>. An empty database gets a room that is always
open, and a trial evening that starts three minutes later.

[More commands, and how to look inside](infra/README.md) ·
[The office of the staff](services/director-service/README.md#the-office-of-the-staff) ·
[Production on one machine](infra/production/README.md)

## Find your way

| | |
|---|---|
| [`contracts`](contracts/README.md) | Everything that crosses a process boundary, described once |
| [`shared`](shared) | Technical parts without business rules |
| [`programmes`](programmes) | Evenings, as YAML |
| [`agent-system/plans`](agent-system/plans) | [Requirements](agent-system/plans/product/product-requirements.md), [system design](agent-system/plans/architecture/system-design.md) and [progress](agent-system/plans/progress/README.md), in Vietnamese |

**Not ready for the public yet.** There has been no evening with real guests and no
check on real phones, and music rights and the Vietnamese rules for chat are open
questions. Chat and voice are off unless `CHAT_ELIGIBILITY` says otherwise.

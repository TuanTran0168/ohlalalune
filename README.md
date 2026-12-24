# ohlalalune

A live music lounge (*phòng trà*) for people who are far away. You walk in from
the street, sit down at a table, the lights go out, and a singer comes on stage.
Everybody in the room hears the same moment of the same song.

![Six sceneries](docs/images/sceneries.jpg)

Every show has its own scenery, weather and costumes. Songs come from the
YouTube player, recordings the house uploads, or a small band synthesized in the
browser.
Guests can clap, cheer, light their phones, throw flowers, raise a glass, share
a table with friends, chat, talk by voice, and ask for a song.

## Architecture

```mermaid
flowchart TB
  youtube["YouTube<br/>picture and sound"] --> lounge["Lounge, in the browser<br/>Next.js, Canvas 2D"]
  lounge <-->|"HTTP and WebSocket"| proxy["Caddy<br/>one address"]
  lounge <-->|"voice"| livekit["LiveKit<br/>voice at the tables"]

  proxy <-->|"/api"| director["Director × N<br/>Go"]
  proxy <-->|"/live"| realtime["Realtime × N<br/>Rust, Tokio"]

  director <-->|"everything<br/>worth keeping"| postgres[("PostgreSQL<br/>the truth")]
  director <-->|"shows, tables,<br/>who heard what"| kafka[["Kafka<br/>state and events"]]
  kafka <-->|"the same,<br/>and chat"| realtime
  kafka <-->|"charge, refund,<br/>and the answers"| wallet["Wallet × N<br/>Go"]
  wallet <--> ledger[("Its own database<br/>a ledger of points")]
  realtime <-->|"gestures,<br/>who is online"| redis[("Redis<br/>the passing moment")]
  kafka <-->|"uploads to prepare,<br/>and the results"| media["Media × N<br/>Go, ffmpeg"]
  media <--> store[("Object store, S3<br/>recordings")]
  proxy <-->|"uploads, recordings"| store
```

The Director also keeps its rate limits in Redis, and opens and closes the voice
rooms in LiveKit.

**The server directs, it does not stream.** Picture and sound go straight from
YouTube or the object store to the browser. The backend decides what is on stage right now, and
tells every browser.

### Who does what

| Part | Its job | If it dies |
|---|---|---|
| **Lounge** (Next.js) | Draws the room, plays the song, reports where playback is. Decides nothing | Only that guest is affected |
| **Director** (Go) | Programmes, tables, invitations, song requests, tickets, the office of the staff, moderation. The only one that touches the main database | The show goes on; nobody can change it or choose a seat until it is back |
| **Realtime** (Rust) | Holds the WebSockets, computes every stage cue, corrects each guest's playback, merges gestures, delivers chat | Guests reconnect to another instance; the music does not stop |
| **Wallet** (Go) | Keeps the points of the guests and carries out every command exactly once. Speaks only through Kafka | Orders wait and are finished later; nobody loses a point or a place |
| **Media** (Go, ffmpeg) | Checks uploaded recordings, converts them for every browser, makes them equally loud, measures the voice for the drawn singer. Keeps nothing | New recordings wait; no show notices |
| **Object store** (SeaweedFS, S3) | Recordings. Browsers upload and play directly, the services only sign and take notes | The house band plays instead |
| **PostgreSQL** | The single source of truth | Like losing the Director |
| **Kafka** | Brings the latest state of every show to all Realtime instances, and events back to the Director. Compacted topics: a new instance reads the log and knows everything | Changes wait in the database until it is back |
| **Redis** | Gestures and presence shared between Realtime instances. Nothing in it needs saving | People see only the gestures of guests on their own instance |
| **LiveKit** | Voice between people at one table | No voice; everything else works |

### Four things that happen all evening

**The stage manager skips a song.** The change and its message are written in one
transaction (outbox), so neither can exist without the other.

```mermaid
sequenceDiagram
  participant D as Director
  participant P as PostgreSQL
  participant K as Kafka
  participant R as Realtime × N
  participant B as Every browser
  D->>P: new timeline + message, one transaction
  P-->>D: message waiting in the outbox
  D->>K: whole timeline, revision 8
  K->>R: whole timeline, revision 8
  R->>R: compute the cue from the timeline and the clock
  R->>B: stage cue: now, next, lights
```

A message holds the whole timeline, not the difference, and the highest revision
wins. Lost, late or repeated messages cannot make the show wrong.

**A guest claps.** Thousands of claps become four small messages a second.

```mermaid
sequenceDiagram
  participant B as One browser
  participant R1 as Realtime 1
  participant X as Redis
  participant R2 as Realtime 2
  participant O as Everybody else
  B->>R1: clap
  R1->>R1: count, every 250 ms
  R1->>X: one message with all gestures of its guests
  X->>R2: the same message
  R2->>O: one pulse: how loud, how many lights, how many flowers
```

**A guest's video falls behind.** The browser reports its position. Realtime
compares it with the timeline and, when it is more than 1.5 seconds off, answers
with the position to jump to. Browsers never decide this themselves, and a guest
who paused on purpose is left alone.

**A guest buys a ticket.** The place and the points live in two databases, so no
transaction can cover both. A saga does: every step is saved, and every step can
be repeated or taken back.

```mermaid
sequenceDiagram
  participant B as Browser
  participant D as Director
  participant K as Kafka
  participant W as Wallet
  B->>D: buy, with an order number the browser chose
  D->>D: hold a place + "charge", one transaction
  D-->>B: awaiting payment
  D->>K: charge 40 points for this order
  K->>W: charge 40 points for this order
  W->>W: ledger + answer, one transaction. A repeated command gets the same answer
  W->>K: charged, or not enough points
  K->>D: charged, or not enough points
  D->>D: ticket issued, or place released
  Note over D,W: No answer in two minutes: the place is released, and the charge is refunded if it happened
```

Points are not money: they are given away and cannot be bought or changed back.
The details, with everything that can go wrong, are in the
[box office design](agent-system/plans/architecture/box-office-design.md).

**A manager uploads a video.** The file never passes through the Director, and
converting it never slows down a show.

```mermaid
sequenceDiagram
  participant B as Browser
  participant D as Director
  participant S as Object store
  participant M as Media
  B->>D: may I upload 300 MB?
  D-->>B: signed addresses for the parts that are missing
  B->>S: three parts at a time. After a lost connection only what is missing
  B->>D: done
  D->>S: is everything there? put it together
  D->>M: prepare it, through the outbox and Kafka
  M->>S: read the original, write what will be played
  M->>D: ready, 3 minutes 42, through Kafka
```

The reasons, and why the files are not in a database, are in the
[recordings design](agent-system/plans/architecture/recordings-design.md).

**The room wants one more song.** The number that decides is the number everybody
sees, and only the Director may change the show.

```mermaid
sequenceDiagram
  participant B as Browsers
  participant R as Realtime × N
  participant K as Kafka
  participant D as Director
  participant P as PostgreSQL
  B->>R: one more song!
  R->>B: a quarter of the room is asking
  R->>K: every two seconds: what the whole room did
  K->>D: what the whole room did
  D->>P: remember it once, however many instances told it
  D->>P: half of the room asked? add the secret song, one transaction
  P-->>D: the new timeline goes out like every other change
```

The same few hundred kilobytes let guests live through the evening again later,
with the applause of that night where it was. The reasons are in the
[room memory design](agent-system/plans/architecture/room-memory-design.md).

### Inside a service

All services are built the same way, and machines check it: one crate per layer
in Rust, `depguard` in Go, import rules in ESLint for the lounge.

```mermaid
flowchart LR
  bootstrap["bootstrap<br/>starts and connects"] --> adapters["adapters<br/>HTTP, WebSocket, SQL,<br/>Kafka, Redis"]
  adapters --> application["application<br/>use cases, and the ports<br/>they need"]
  application --> domain["domain<br/>rules of the lounge,<br/>no input or output"]
```

What crosses between processes is described once in [`contracts`](contracts/README.md),
with fixtures that Go, Rust and TypeScript must all read identically.

More: [what runs where and how to look inside](infra/README.md), and the full
[system design](agent-system/plans/architecture/system-design.md) (Vietnamese)
with the reasons, the alternatives, and what is not built yet.

## Measured

5,000 guests in one room, two Realtime instances, everything on one laptop
([full report](tools/load-test/latest-report.md)):

| | Goal | Measured |
|---|---|---|
| Connections lost | 0 | 0 |
| A raised glass seen by others, p95 | 600 ms | 478 ms |
| A skipped song reaching everybody, p99 | 2 s | 106 ms |
| All 5,000 back after losing the network | 30 s | 1.6 s; 5.8 s in the run before |

## Run it

You need Docker. The first start compiles everything and takes a few minutes.

```sh
./run.sh local-up      # http://localhost:42300
./run.sh observe       # Grafana on http://localhost:42030
```

In PowerShell write `.\run local-up`; Git for Windows must be installed. With
Make, `make local-up` does the same. The commands below work in all three ways.

An empty database gets two shows: a room that is always open, and a trial
evening that starts three minutes later. Its two videos are placeholders from
Blender's open movies.

Start another evening:

```sh
docker exec ohlalalune-local-director-1-1 go run ./cmd/stage-manager import-programme --starts-in 2m ../../programmes/moonlit-wharf.yaml
```

### The office of the staff

Recordings are uploaded, evenings composed and scheduled, tickets sold and
vouchers made on <http://localhost:42300/admin>. Accounts are created on the server; the password
is shown once:

```sh
docker exec ohlalalune-local-director-1-1 go run ./cmd/stage-manager create-staff --username lan --role manager
```

Only programmes without YouTube videos can sell tickets, such as
[`velvet-night`](programmes/velvet-night.yaml).

| Command | What it does |
|---|---|
| `check` | Types, lint and tests that need neither Docker nor a browser |
| `test` | The above, the Rust service, and the lounge in a real browser |
| `test-stack` | Whole evenings on the running stack: with an encore, with tickets, and with an uploaded video |
| `chaos-director` | Breaks the stack during a show |
| `chaos-box-office` | Kills services while a crowd buys tickets, then counts every point |
| `load-test` | 5,000 guests |
| `measure-room` | Frame time, darkness and sound in all sceneries |
| `lounge-dev` | The lounge with hot reload |

## Find your way

| Folder | What is there |
|---|---|
| [`apps/ohlalalune-lounge`](apps/ohlalalune-lounge) | What guests see and hear |
| [`services/director-service`](services/director-service) | Go service |
| [`services/wallet-service`](services/wallet-service) | Go service |
| [`services/media-service`](services/media-service) | Go service with ffmpeg |
| [`services/realtime-service`](services/realtime-service) | Rust service |
| [`contracts`](contracts/README.md) | Everything that crosses a process boundary |
| [`shared`](shared) | Technical parts without business rules |
| [`infra`](infra/README.md) | PostgreSQL, Redis, Kafka, object store, LiveKit, proxy, Grafana: one folder each. [Production on one machine](infra/production/README.md) |
| [`programmes`](programmes) | Evenings, as YAML |
| [`agent-system/plans`](agent-system/plans) | [Requirements](agent-system/plans/product/product-requirements.md) and [system design](agent-system/plans/architecture/system-design.md), in Vietnamese; [progress](agent-system/plans/progress/README.md) |
| [`demos/tea-room-show`](demos/tea-room-show) | The demo this grew from |

## Before opening it to the public

Not yet done: real evenings with guests, checks on real phones, answers about
music rights and about Vietnamese rules for chat. Chat and voice are off unless
`CHAT_ELIGIBILITY` says otherwise.

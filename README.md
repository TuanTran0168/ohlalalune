<img src="docs/images/logo.svg" alt="A singer before a full moon, over the water" width="150" align="right">

# ohlalalune

A live music lounge (*phòng trà*) for people who are far away. You walk in from
the street, sit down at a table, the lights go out, and a singer comes on stage.
Everybody in the room hears the same moment of the same song.

[![A visit: from the front page through a garden gate to a table, where a singer and the band play. The guest claps, raises a glass, chats and walks to a rooftop, and the staff choose another band](docs/images/visit.webp)](docs/images/visit.mp4)

Everything in the film is drawn by the browser, and the singer is fictional. Press it for a sharper version.

- **Music** from YouTube, SoundCloud or Vimeo, from recordings the house uploads, or from a small band played by the browser.
- **Rooms that never close.** One of them follows the hour: folk songs in the morning, jazz at night. Type a song or a name to find the room that plays it.
- **A stage for every mood.** Thirteen places, each with a way in of its own, nine singers, twelve costumes and thirteen bands that sound like who is playing. The staff put them together and see the result at once, and the house dresses up for the season.
- **A room that reacts.** Clap, light your phone, throw flowers, raise a glass, share a table, chat and talk.
- **Your own song.** Pick one from the list or paste a link, and the whole room hears it.
- **Whole evenings.** Buy a ticket with points, call the singer back, and live through the night again later.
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
YouTube and the like, or the object store, to the browser. The backend only says what is on
stage now, and everybody follows the same clock.

**When a song is changed, the whole room follows.** The change and its message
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

The same few ideas carry everything else. The details are one click away:

| What happens | How, in one line | Step by step |
|---|---|---|
| Thousands clap at once | Each instance counts its own guests and sends the others four small messages a second | [Realtime](services/realtime-service/README.md#what-it-does) |
| A ticket is bought | The place and the points live in two databases, so a saga saves every step and can take it back | [Wallet](services/wallet-service/README.md#buying-a-ticket) |
| A recording is uploaded | The file goes straight to the object store, and is made playable in the background | [Media](services/media-service/README.md) |
| A guest asks for a song | It is put into the timeline at once, so it comes on time even if the Director stops | [Design](agent-system/plans/architecture/guest-songs-design.md) |

Why it is built like this: [system design](agent-system/plans/architecture/system-design.md), in Vietnamese.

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

## What is in each folder

```txt
ohlalalune
├── apps
│   └── ohlalalune-lounge     the site: what guests see and hear, and the office of the staff
├── services                  the backend, one folder for each program that runs
│   ├── director-service      decides what is on stage, sells tickets, serves the office
│   ├── realtime-service      holds the connection of every guest
│   ├── wallet-service        keeps the points
│   └── media-service         converts uploaded recordings
├── contracts                 the shape of every message between those programs
├── shared                    code that several services use, without business rules
├── programmes                evenings and music rooms, written as text files
├── infra                     Kafka, databases, Caddy, and how to run it on a server
├── tools                     load test, breaking things on purpose, helpers for CI
├── agent-system              requirements, designs, progress, and the rules for code
└── docs                      pictures of this page
```

| I want to… | Open |
|---|---|
| change what a guest sees | [`apps/ohlalalune-lounge`](apps/ohlalalune-lounge/README.md#find-your-way) |
| change what the show does | [`services/director-service`](services/director-service/README.md) |
| add a field to a message | [`contracts`](contracts/README.md) first, then the code |
| add a song, an evening or a room | the office at `/admin`, or [`programmes`](programmes/README.md) and `./run.sh seed` |
| use a retry, an outbox or a logger again | [`shared`](shared/README.md) |
| start it, or look inside Kafka and the databases | [`infra`](infra/README.md) |
| see how it behaves under load or when something dies | [`tools`](tools/README.md) |
| know why something is the way it is | [`agent-system`](agent-system/README.md) |

Each of these folders says at its top what it holds.

**Not ready for the public yet.** There has been no evening with real guests and no
check on real phones, and music rights and the Vietnamese rules for chat are open
questions. Chat and voice are off unless `CHAT_ELIGIBILITY` says otherwise.

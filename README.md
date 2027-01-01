![Ohlalalune: a live music lounge for people who are far away. A singer before a full moon, over the water](docs/images/banner.webp)

You walk in from the street, sit down at a table, the lights go out, and a singer comes on
stage. Everybody in the room hears the same second of the same song.

[![A visit: through a neon door to a table, where a singer and the band play. The guest claps, raises a glass and walks to a terrace at sunset, and the staff try on other looks](docs/images/visit.webp)](docs/images/visit.mp4)

<p align="center"><sub>Drawn by the browser, with a fictional singer. <a href="docs/images/visit.mp4">The whole visit, in full quality</a></sub></p>

- **Music** from YouTube, SoundCloud or Vimeo, from uploads, or from a small band the browser plays.
- **Rooms that never close,** and evenings with tickets, paid with points.
- **Thirteen places** with their own gates, singers and bands, in four looks and dressed for the season.
- **A room that reacts:** clap, light your phone, raise a glass, share a table, chat, talk, ask for a song.
- **An office for the staff** to compose evenings, run the rooms and choose the look.

## Architecture

![Five layers. App: the guest lounge and the staff office. Entry: Caddy. Service: Director, Realtime, Wallet, Media, with LiveKit beside them. Message: Kafka. Database: one storage for each service. Each service is built of the same four layers: bootstrap, adapters, application, domain](docs/images/architecture.svg)

## How it works

**The server directs, it does not stream.** Sound and picture come straight from where the song
is kept. The backend only says what plays now.

![A song is changed, the Director saves it, Kafka passes it on, Realtime tells the room, and guests in three cities hear the same second](docs/images/how-it-works.svg)

With 5,000 guests in one room on one laptop, a skipped song reaches everybody within 106 ms, and
all are back within 6 s after losing the network ([how it was measured](tools/load-test/latest-report.md)).

## Run it

You need [Docker](https://www.docker.com/products/docker-desktop/), running, and on Windows also
[Git](https://git-scm.com). Nothing else: no Go, Rust or Node.

### 1. Start

| | Linux, macOS, Git Bash | PowerShell |
|---|---|---|
| **Everything** | `./run.sh start` | `.\run start` |
| **Only what hearing music needs** | `./run.sh start-essential` | `.\run start-essential` |

Take the second one to look around, or on a small machine. The command is done when it says
`Ready`. The first time takes some minutes, because everything is compiled.

| | Everything | Essential |
|---|---|---|
| Music rooms, the stage, gestures, chat, song requests, the office | yes | yes |
| Points and tickets, uploaded recordings, voice at a table, letters, notices | yes | no |
| Containers, memory | 16, about 1.5 GB | 7, about 1.1 GB |

Change from one to the other at any time with the same two commands. Nothing is lost.

### 2. Use it

| Open | To |
|---|---|
| <http://localhost:42300> | Hear music: choose a room, a name and a seat. A second browser is a second guest |
| <http://localhost:42300/admin> | Run the house: rooms, songs, tickets, looks, statistics. The name and password are `LOCAL_STAFF_USERNAME` and `LOCAL_STAFF_PASSWORD` in [`.env.local`](.env.local) |
| <http://localhost:42025> | Read the letters to guests. None leaves your machine. Not in the essential set |

### 3. Fill it with data

The first start already opens nine music rooms and makes the staff account, so this is for later:

| | Linux, macOS, Git Bash | PowerShell |
|---|---|---|
| **The nine rooms**, after you closed one or changed a file in [`programmes`](programmes/README.md) | `./run.sh seed` | `.\run seed` |
| **An evening with tickets**, 30 minutes from now | `./run.sh seed-evening` | `.\run seed-evening` |

`seed` never opens a room twice. To sell tickets for the evening, press **Bán vé** next to it in
the office. Every guest has 100 points to begin with.

### 4. Stop

`./run.sh stop`, or `.\run stop`. Rooms, points and recordings are kept for the next start.

[Every command](infra/README.md#commands) · [On a server](infra/production/README.md)

## Find your way

| Folder | What it holds |
|---|---|
| [`apps/ohlalalune-lounge`](apps/ohlalalune-lounge/README.md) | The site: what guests see and hear, and the office of the staff. Next.js |
| [`services/director-service`](services/director-service/README.md) | Decides what is on stage, sells tickets, serves the office. Go |
| [`services/realtime-service`](services/realtime-service/README.md) | Holds the connection of every guest. Rust |
| [`services/wallet-service`](services/wallet-service/README.md) | Keeps the points, and [takes a ticket back](services/wallet-service/README.md#buying-a-ticket) when a step fails. Go |
| [`services/media-service`](services/media-service/README.md) | Makes uploaded recordings playable everywhere. Go, ffmpeg |
| [`contracts`](contracts/README.md) | The shape of every message between them. Changed first |
| [`shared`](shared/README.md) | Code that several services use, without business rules |
| [`programmes`](programmes/README.md) | Evenings and music rooms, written as text files |
| [`infra`](infra/README.md) | Kafka, databases, Caddy |
| [`tools`](tools/README.md) | Load test, breaking things on purpose, helpers for CI |
| [`agent-system`](agent-system/README.md) | Requirements, [designs and their reasons](agent-system/plans/architecture/system-design.md), rules for code. Mostly in Vietnamese |

**Not ready for the public yet:** no evening with real guests and no check on real phones so far,
and music rights and the Vietnamese rules for chat are open questions.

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

You need Docker. The first start compiles everything and takes a few minutes.

```sh
./run.sh local-up-detached
```

In PowerShell write `.\run` instead of `./run.sh`, here and below.

### After it has started

Nine music rooms are open from the first start, so there is something to hear at once:
ballads, songs of masked singers, Bùi Anh Tuấn, jazz, and a room that follows the hour.

| To do | Where |
|---|---|
| Hear music | <http://localhost:42300>: choose a room, a name and a seat. A second browser is a second guest |
| Run the house | <http://localhost:42300/admin>, as the manager named under `LOCAL_STAFF_USERNAME` in [`.env.local`](.env.local). Songs, rooms, looks, seasons and statistics are here |
| Sell tickets | Put an evening on the calendar with the command below, then press **Bán vé** next to it in the office. Every guest gets 100 points to begin with; **Phiếu điểm** makes vouchers for more |
| Read the letters | <http://localhost:42025>. None of them leaves your machine |
| Bring the rooms back | `./run.sh seed`, after you closed one or changed a file in [`programmes`](programmes/README.md) |
| Stop | `./run.sh local-down`. Rooms, points and recordings stay |

```sh
docker exec ohlalalune-director-1 go run ./cmd/stage-manager import-programme --starts-in 30m ../../programmes/velvet-night.yaml
```

[More commands](infra/README.md) · [On a server](infra/production/README.md)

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

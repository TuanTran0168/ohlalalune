# ohlalalune

A live music lounge (*phòng trà*) for people who are far away. You walk in from
the street, sit down at a table, the lights go out, and a singer comes on stage.
Everybody in the room hears the same moment of the same song.

![A guest at a table, with the singer, the band and the chat](docs/images/room.jpg)

- **Music** from YouTube, from recordings the house uploads, or from a small band played by the browser.
- **A room that reacts.** Clap, light your phone, throw flowers, raise a glass, share a table, chat and talk.
- **Whole evenings.** Buy a ticket with points, ask for a song, call the singer back, and live through the night again later.
- **An office for the staff** to upload recordings, compose evenings and sell tickets.

## Architecture

![The lounge reaches the Director and Realtime through one proxy. The services speak to each other only through Kafka, and each has its own storage](docs/images/architecture.svg)

| Part | Its job | Built with |
|---|---|---|
| [Lounge](apps/ohlalalune-lounge/README.md) | What guests see and hear | Next.js, Canvas 2D |
| [Director](services/director-service/README.md) | Decides what happens: shows, tables, tickets, the office | Go, PostgreSQL |
| [Realtime](services/realtime-service/README.md) | Tells every guest at the same moment | Rust, Tokio, Redis |
| [Wallet](services/wallet-service/README.md) | Moves points, each order exactly once | Go, PostgreSQL |
| [Media](services/media-service/README.md) | Makes uploaded recordings playable everywhere | Go, ffmpeg |

Four ideas hold it together:

1. **The server directs, it does not stream.** Sound and picture go straight from
   YouTube or the object store to the browser. The backend only says what is on stage now.
2. **State, not differences.** A Kafka message holds the whole timeline of a show, and the
   highest revision wins. Lost, late or repeated messages do no harm.
3. **A change and its message are one transaction** (outbox). Where two databases take part,
   as with tickets, a [saga](services/wallet-service/README.md#buying-a-ticket) takes over.
4. **Dependencies point inwards:** `bootstrap → adapters → application → domain`, in every
   service. Linters fail the build otherwise.

## Measured

5,000 guests in one room, everything on one laptop ([full report](tools/load-test/latest-report.md)):

| | Goal | Measured |
|---|---|---|
| Connections lost | 0 | 0 |
| A raised glass seen by others, p95 | 600 ms | 478 ms |
| A skipped song reaching everybody, p99 | 2 s | 106 ms |
| All 5,000 back after losing the network | 30 s | 1.6 s; 5.8 s in the run before |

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

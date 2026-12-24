# ohlalalune

A live music lounge (*phòng trà*) for people who are far away. You walk in from
the street, sit down at a table, the lights go out, and a singer comes on stage.
Everybody in the room hears the same moment of the same song.

![Six sceneries](docs/images/sceneries.jpg)

Every show has its own scenery, weather and costumes. Songs come from the
YouTube player, licensed recordings, or a small band synthesized in the browser.
Guests can clap, cheer, light their phones, throw flowers, raise a glass, share
a table with friends, chat, talk by voice, and ask for a song.

## How it works

```mermaid
flowchart LR
  browser["Lounge<br/>Next.js, Canvas 2D"] <-->|WebSocket| realtime["Realtime × N<br/>Rust, Tokio"]
  browser -->|HTTP| director["Director × N<br/>Go"]
  browser <-->|voice| livekit["LiveKit"]
  browser -->|"picture and sound"| youtube["YouTube"]
  director <--> postgres[("PostgreSQL")]
  director -->|"outbox"| kafka["Kafka"]
  kafka <--> realtime
  realtime <-->|"pulse of the room"| redis[("Redis")]
```

- **The server directs, it does not stream.** The state of a show is computed
  from a timeline and the clock, so lost, late or repeated messages cannot make
  it wrong.
- **Director (Go)** owns the truth: programmes, tables, song requests, ticket
  stubs. Changes and their messages are written in one transaction (outbox).
- **Realtime (Rust)** holds the connections, computes every cue once for the
  whole room, corrects each guest's playback, and merges thousands of gestures
  into four small messages a second.
- **If every Director dies, the show goes on.** `make chaos-director` proves it.
- **Clean Architecture, checked by machines:** one crate per layer in Rust,
  `depguard` in Go, import rules in ESLint.
- **Contracts first:** JSON Schemas and fixtures that Go, Rust and TypeScript
  must all read and write identically.

## Measured

5,000 guests in one room, two Realtime instances, everything on one laptop
([full report](tools/load-test/latest-report.md)):

| | Goal | Measured |
|---|---|---|
| Connections lost | 0 | 0 |
| A raised glass seen by others, p95 | 600 ms | 473 ms |
| A skipped song reaching everybody, p99 | 2 s | 35 ms |
| All 5,000 back after losing the network | 30 s | 1.5 s |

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

| Command | What it does |
|---|---|
| `check` | Types, lint and tests that need neither Docker nor a browser |
| `test` | The above, the Rust service, and the lounge in a real browser |
| `test-stack` | Two guests spend a whole evening on the running stack |
| `chaos-director` | Breaks the stack during a show |
| `load-test` | 5,000 guests |
| `measure-room` | Frame time, darkness and sound in all sceneries |
| `lounge-dev` | The lounge with hot reload |

## Find your way

| Folder | What is there |
|---|---|
| [`apps/ohlalalune-lounge`](apps/ohlalalune-lounge) | What guests see and hear |
| [`services/director-service`](services/director-service) | Go service |
| [`services/realtime-service`](services/realtime-service) | Rust service |
| [`contracts`](contracts/README.md) | Everything that crosses a process boundary |
| [`shared`](shared) | Technical parts without business rules |
| [`programmes`](programmes) | Evenings, as YAML |
| [`agent-system/plans`](agent-system/plans) | [Requirements](agent-system/plans/product/product-requirements.md) and [system design](agent-system/plans/architecture/system-design.md), in Vietnamese |
| [`demos/tea-room-show`](demos/tea-room-show) | The demo this grew from |

## Before opening it to the public

Not yet done: real evenings with guests, checks on real phones, answers about
music rights and about Vietnamese rules for chat. Chat and voice are off unless
`CHAT_ELIGIBILITY` says otherwise.

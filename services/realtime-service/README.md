# Realtime

Holds the WebSocket of every guest and makes thousands of them live the same
moment. Written in Rust on Tokio. It decides nothing about the show: it works out
what the Director's timeline means right now.

## What it does

- **Cues.** From the timeline and the clock it computes what is on stage now and next.
- **Playback.** Every browser reports its position. A guest more than 1.5 seconds off is told
  where to jump, at most three times a song. A guest who paused on purpose is left alone.
- **Gestures.** Thousands of claps become four small messages a second.
- **Chat.** Checked, slowed down when the room is busy, and delivered in the same order to all.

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

## Under load

An instance that falls behind gives things up in this order: pulses half as often, then
position reports less often, then new guests go to another instance. Cues are never on the
list. Every queue has a size, and a guest too slow to read is cut off rather than waited for.

## If it fails

| What is away | What guests notice |
|---|---|
| One instance | Its guests reconnect to another. The music does not stop |
| Every instance | The browsers know the next segment and go on alone for a while |
| Redis | Guests see only the gestures of guests on their own instance |
| Kafka | The show runs from the last timeline; chat stops |

A new instance reads the compacted topics from the start and then knows every show.

## Find your way

One crate per layer, so the compiler refuses a dependency in the wrong direction.

| Crate | What is there |
|---|---|
| [`domain`](crates/domain/src) | `timeline`, `playback`, `gestures`, `moments`, `chat`, `load`. No input or output |
| [`application`](crates/application/src) | Rooms, sessions, the stage and the pulse, and the ports they need |
| [`adapters`](crates/adapters/src) | WebSocket, Kafka, Redis, admission tokens |
| [`service`](crates/service/src) | Reads the settings and starts everything |

Messages are described in [`contracts/schemas/websocket`](../../contracts/schemas/websocket).
Port 8081 serves guests at `/live`. Port 9090 has `/readyz` and `/metrics`, for the inside only.

## Settings

| Variable | Default | |
|---|---|---|
| `KAFKA_BROKERS`, `REDIS_URL` | required | |
| `ADMISSION_PUBLIC_KEY_FILES` | required | `key-id=path`, several separated by commas, so keys can be changed without a stop |
| `MAXIMUM_CONNECTIONS` | 10,000 | Per instance |
| `DRIFT_TOLERANCE_MILLISECONDS` | 1,500 | |
| `DRAIN_WITHIN_MILLISECONDS` | 10,000 | How long guests have to move before a stop |
| `BLOCKED_WORDS_FILE` | [built in](blocked-words.txt) | |

All of them: [`configuration.rs`](crates/service/src/configuration.rs).

## Work on it

```sh
cargo test
../../run.sh realtime-reload   # compiles it for the local stack, one instance at a time
```

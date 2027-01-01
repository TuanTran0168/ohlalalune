# Director

Decides everything that happens in the lounge and is the only one that writes to
the main database. Written in Go.

It looks after programmes and shows, tables and invitations, song requests,
tickets, recordings, moderation, old evenings, and the office of the staff.

## How a show changes

```mermaid
sequenceDiagram
  participant D as Director
  participant P as PostgreSQL
  participant K as Kafka
  participant R as Realtime × N
  D->>P: new timeline + message, one transaction
  P-->>D: message waiting in the outbox
  D->>K: whole timeline, revision 8
  K->>R: whole timeline, revision 8
```

- **One conductor per show.** All instances run; a lease in PostgreSQL says which one
  conducts. Every 2 seconds one statement renews all of them; they end after 10, so another takes over by itself.
- **The highest revision wins.** Two people changing a show at once cannot overwrite each other.
- **A crowd asks once.** What every guest asks at the door is cached for a second, so
  thousands of guests share one trip to the database.

## One more song

A programme may keep one song secret. During the goodbye the guests can ask for it.

```mermaid
sequenceDiagram
  participant B as Browsers
  participant R as Realtime × N
  participant K as Kafka
  participant D as Director
  participant P as PostgreSQL
  B->>R: one more song!
  R->>B: a quarter of the room is asking
  R->>K: every two seconds, what the whole room did
  K->>D: the same
  D->>P: remember it once, however many instances told it
  D->>P: half of the room asked? add the secret song
```

The same record lets guests live through the evening again later. Why it works this way:
[room memory design](../../agent-system/plans/architecture/room-memory-design.md).
Tickets are explained at the [wallet](../wallet-service/README.md#buying-a-ticket),
uploads at [media](../media-service/README.md).

## What happened

The same record becomes [statistics](../../agent-system/plans/architecture/statistics-design.md).

```mermaid
flowchart LR
  K[["Kafka: what each room did"]] -->|"one statement"| M[("moments, every few seconds")]
  M -->|"only new rows are added up"| H[("hours, per song")]
  M --> E["One evening"]
  H --> O["7, 30 or 90 days"]
```

- **Counted once,** however often Kafka repeats it: only rows that are new reach the sums.
- **Rooms are counted, not people.** Chat is never stored, only how many messages there were.
- **One page is one snapshot,** read in one trip to the database.

## Company for somebody who listens alone

```mermaid
flowchart LR
  L[("lease: one Director per room")] --> H["Host"]
  H -->|"one WebSocket for each simulated guest"| R["Realtime × N"]
  R -->|"cues, audience, chat"| H
  H --- Y["Party: who claps, who answers, when to be quiet"]
```

A manager can fill a music room up with simulated guests. They come in through the
same door as browsers, with an admission that says what they are, so every message
carries a mark and every count keeps them apart. They leave as people come. What they
do is decided in `internal/domain/company` without a clock or a network, and what they
say is in `internal/adapters/words`. Each has one of eight characters (who speaks, how
soon, who claps) and a line of its own; asked for a person, they say what they are.
In a long silence two of them may talk with each other, turn by turn, until a person
speaks. Without `COMPANY_ROOM_URLS` there are none.
Reasons: [design](../../agent-system/plans/architecture/company-design.md).

## Songs that guests ask for

```mermaid
flowchart LR
  G["Guest in a music room"] -->|"a song of the room, or a link"| U["GuestSongs"]
  U -->|"which song is this?"| P["MusicProvider: one per place"]
  U -->|"ServeGuests"| T["Running order: on stage, requests, house"]
  T -->|outbox| R["Realtime"]
```

In a room that is open around the clock, a request is written into the running order
at the moment it is made, so it is played even when every Director is down. The round
of the house waits in `shows.house_timeline` and returns when all requests were heard.
A room that follows the hour gives a request the time of other songs of the same part,
so every later part still begins when it always does.

A link is never opened. `internal/adapters/musicproviders` takes the song out of the
address and asks the provider about it at an address of our own list. A new provider is
one entry there, one in `contracts/music-providers.json`, and a player in the lounge.
The staff ask the same providers through `MusicLinks` when they compose an evening or
a room.
Reasons: [design](../../agent-system/plans/architecture/guest-songs-design.md).

## Telling guests something

```mermaid
sequenceDiagram
  participant H as Herald, every 30 s
  participant P as PostgreSQL
  participant O as Postman, every 5 s
  participant M as Mail server
  H->>P: who has to be told, and was not?
  H->>P: one notice for each, never a second one
  Note over P: a sold ticket writes its notice in the same transaction
  O->>P: take what is due
  O->>M: the letter
  O->>P: sent, or try again later
```

Five kinds of notice on three ways, the site, mail and the phone, each with a switch
in the office. Letters about a bought ticket are written but switched off. Nobody gets a
letter before a code sent to that address was typed in, and every letter has a link
that ends them and deletes the address. On your machine every letter stays in the
trial mailbox at <http://localhost:42025>.

Phones are told through the push service of their browser (Web Push). It cannot read
the notice, which is encrypted for that one browser, and only known services are
called, because the address comes from the browser. A courier sends ten at a time, and
a service that is down only holds up its own devices. Reasons:
[design of notices](../../agent-system/plans/architecture/notices-design.md).

## Favourite songs

A song is the same wherever it is played: the same recording, the same YouTube video
from the same second, or the same arrangement of the house band. `show_songs` is the
way back from a song to the shows that still play it, written in the same transaction
as the show. From it come the hearts in the room, the page that says where a song is
heard next, and at most one notice a day about an evening that has it. An encore is
not in it until the room has asked for it. Reasons:
[design of favourite songs](../../agent-system/plans/architecture/favourite-songs-design.md).

## The office of the staff

At <http://localhost:42300/admin> recordings are uploaded, evenings composed and
scheduled, tickets sold and vouchers made. The local stack has a manager from the
start, named in [`.env.local`](../../.env.local). It is never made where the site is
served over HTTPS. Every other account is created on the server, and the password is
shown once:

```sh
docker exec ohlalalune-director-1 go run ./cmd/stage-manager create-staff --username lan --role manager
```

Only programmes without songs from YouTube, SoundCloud or Vimeo can sell tickets, such as
[`velvet-night`](../../programmes/velvet-night.yaml). `stage-manager` also starts an
evening from a file, skips a song, cancels a show and mutes a guest; without a
command it lists what it can do:

```sh
docker exec ohlalalune-director-1 go run ./cmd/stage-manager import-programme --starts-in 2m ../../programmes/moonlit-wharf.yaml
```

Music rooms come from files as well. `./run.sh seed` opens every room of
[`programmes`](../../programmes) that is missing and brings the others up to date, as
often as you like. The song of this moment goes on, and so do the songs guests asked for.

## If it fails

| What is away | What guests notice |
|---|---|
| Every Director | The show goes on. Nobody can choose a seat or change the show until one is back |
| Kafka | Changes wait in the outbox |
| Redis | Rate limits are looser, and nobody can add a mail address |
| Mail server | Letters wait; notices on the site go on |
| A push service | Its phones are told later; others are told as always |
| LiveKit | No voice |

`./run.sh chaos-director` breaks these on purpose during a show.

## Find your way

| Folder | What is there |
|---|---|
| `internal/domain` | The rules: `show`, `programme`, `seating`, `ticketing`, `songrequest`, `recording`, `notice`, `staff`, `moderation` and others |
| `internal/application` | Use cases, and the ports they need |
| `internal/adapters` | HTTP, PostgreSQL with its migrations, Kafka, Redis, LiveKit, object store, mail |
| `internal/bootstrap` | Reads the settings and puts everything together |
| `cmd` | `service`, `migrate`, `stage-manager` |

The HTTP interface is described in [`openapi.yaml`](../../contracts/openapi.yaml).
Port 8080 serves it. Port 9090 has `/readyz` and `/metrics`, for the inside only.

## Settings

| Variable | Default | |
|---|---|---|
| `DATABASE_URL`, `KAFKA_BROKERS`, `REDIS_URL` | required | |
| `ADMISSION_KEY_ID`, `ADMISSION_PRIVATE_KEY_FILE` | required | Signs the admissions that Realtime checks |
| `OBJECT_STORE_ENDPOINT`, `OBJECT_STORE_PUBLIC_ENDPOINT`, `OBJECT_STORE_ACCESS_KEY`, `OBJECT_STORE_SECRET_KEY`, `ORIGINALS_BUCKET`, `PUBLISHED_BUCKET` | see [compose](docker-compose-local.yaml) | |
| `RECORDING_LIMIT_BYTES` | 8 GB | All recordings together |
| `CHAT_HISTORY` | `true` | Keep what people say, so that whoever comes later can read it. Anything else keeps only the number of messages |
| `CHAT_ELIGIBILITY` | `disabled` | Or `invited_only` with `CHAT_INVITATION_CODE`, or `everyone` |
| `LIVEKIT_PUBLIC_URL`, `LIVEKIT_API_URL`, `LIVEKIT_API_KEY`, `LIVEKIT_API_SECRET` | empty | Without them there is no voice |
| `SMTP_URL`, `MAIL_FROM`, `PUBLIC_ORIGIN` | empty | Like `smtps://user:password@smtp.example.org:465`. Without them there are no letters |
| `MUSIC_PROVIDERS` | all | Which places guests may paste links from, like `youtube,vimeo` |
| `IS_SECURE` | `true` | `false` only without HTTPS |

All of them: [`configuration.go`](internal/bootstrap/configuration.go).

## Test

```sh
go test ./...
```

Tests that need PostgreSQL, Kafka, Redis, LiveKit or the object store are skipped unless
`TEST_DATABASE_URL`, `TEST_KAFKA_BROKERS`, `TEST_REDIS_URL` and the like are set. CI sets them.

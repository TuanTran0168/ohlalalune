# Infrastructure

Everything the services need but we did not write. One folder each; the root
[`docker-compose-local.yaml`](../docker-compose-local.yaml) puts them together
with the services.

| Folder | What it is | What it holds here | Kept after a restart |
|---|---|---|---|
| [`postgres`](postgres/docker-compose-local.yaml) | PostgreSQL 17 | The truth: shows, tables, song requests, tickets, who heard what. The wallet has a database and an account of its own, so neither service can read the other | Yes, volume `postgres-data` |
| [`redis`](redis/docker-compose-local.yaml) | Redis 7.4 | The passing moment: gestures, who is online, rate limits | No, on purpose |
| [`kafka`](kafka/docker-compose-local.yaml) | Kafka 4.1, one broker, no ZooKeeper | The latest state of every show, and events between the services | Yes, volume `kafka-data` |
| [`object-store`](object-store/docker-compose-local.yaml) | SeaweedFS, speaks S3 | Uploaded recordings: the originals until they are converted, and what guests play. Only the latter can be read without an account | Yes, volume `object-store-data` |
| [`livekit`](livekit) | LiveKit | Voice between people at one table | Nothing to keep |
| [`mailbox`](mailbox/docker-compose-local.yaml) | Mailpit, only on a developer's machine | Every letter the Director sends, on <http://localhost:42025>. None goes out | No |
| [`proxy`](proxy/Caddyfile) | Caddy | One address for the lounge, the API, the WebSocket and the recordings | Nothing to keep |
| [`production`](production/README.md) | All of the above and the services | One rented machine: certificates, new passwords, daily backups | |
| [`observability`](observability) | Prometheus and Grafana | Numbers and one dashboard; started by `run.sh observe` | No |

No container fills the disk with its log: each keeps three files of 20 MB, as
[`logging.yaml`](logging.yaml) says.

The database schemas are not here: each belongs to the only service that may use
it, in
[`director-service/internal/adapters/postgres/migrations`](../services/director-service/internal/adapters/postgres/migrations)
and
[`wallet-service/internal/adapters/postgres/migrations`](../services/wallet-service/internal/adapters/postgres/migrations).
The Kafka topics are created by the Director from
[`contracts`](../contracts/README.md).

## Commands

They live in [`run.sh`](../run.sh). In PowerShell write `.\run <command>`, which needs Git
for Windows; `make <command>` does the same.

| Command | What it does |
|---|---|
| `start` | Starts everything, and returns when it is ready |
| `start-essential` | Starts only what hearing music needs, and stops the rest |
| `seed` | Opens the nine music rooms, or brings them up to date with [`programmes`](../programmes/README.md) |
| `seed-evening` | Puts an evening with tickets on the calendar, 30 minutes from now |
| `stop` | Stops everything; data is kept |
| `status`, `logs` | What runs, and what it says |
| `observe` | Adds Grafana on <http://localhost:42030> |
| `lounge-dev` | The lounge with hot reload |
| `realtime-reload` | Compiles Realtime again, one instance at a time |
| `check` | Types, lint and tests that need neither Docker nor a browser |
| `test` | The above, the Rust service, and the lounge in a real browser |
| `test-stack` | Whole evenings on the running stack: with an encore, with tickets, and with an uploaded video |
| `chaos-director` | Breaks the stack during a show |
| `chaos-box-office` | Kills services while a crowd buys tickets, then counts every point |
| `load-test` | 5,000 guests in one room; `./run.sh load-test --rooms 10` spreads them over ten and lets some change rooms |
| `measure-room` | Frame time, darkness and sound in all sceneries |

## Settings

| File | What is in it |
|---|---|
| [`.env.local`](../.env.local) | Every value of the local stack, once, in sections: what services share, then one section for each of them, then the ports |
| [`.env.production.example`](../.env.production.example) | The same for a server. `create-environment.sh` makes `.env.production` from it, with new secrets |
| `.env.local` and `.env.production.example` in the folder of a service, like [the Wallet's](../services/wallet-service/.env.local) | What this service reads, made of the values above |

Every value says whether it is `[required]` or `[optional]`, and what is missing without
it. Compose refuses to start without a required one. CI checks that the notes are true:
`node tools/ci/check-environment.mjs`.

Rooms, songs and gestures also work while the Wallet, Media or LiveKit is stopped. Then
there are no points and paid tickets, no new recordings, or no voice.

## Look inside

Every container says what it is, in the local stack and on a server alike:

| Container | What runs in it |
|---|---|
| `ohlalalune-lounge-frontend` | The pages guests see |
| `ohlalalune-caddy-gateway` | The door in front of everything, at <http://localhost:42300> |
| `ohlalalune-director-1`, `-2` | Shows, tickets, tables, staff |
| `ohlalalune-realtime-1`, `-2` | The connection of every guest in a room |
| `ohlalalune-wallet-1`, `-2` | Points |
| `ohlalalune-media-1` | Converts uploaded recordings |
| `ohlalalune-postgres-database`, `ohlalalune-redis-cache`, `ohlalalune-kafka-broker`, `ohlalalune-seaweedfs-files` | Where things are kept and passed on |
| `ohlalalune-livekit-voice`, `ohlalalune-mailpit-mailbox` | Voice at a table, letters on a developer's machine |
| `ohlalalune-…-prepare`, `ohlalalune-realtime-build` | Run once before the others and stop: `Exited (0)` is right |

Inside the stack they are called by the short name of their service, for example
`postgres:5432`. The names are fixed, so one machine runs one stack: the local one or
the one of `production`.

Addresses for a database client are `localhost` with the ports, name and password
of [`.env.local`](../.env.local). Or without installing anything:

```sh
docker exec -it ohlalalune-postgres-database psql -U ohlalalune -d ohlalalune
docker exec -it ohlalalune-redis-cache redis-cli
docker exec -it ohlalalune-kafka-broker bash -c "/opt/kafka/bin/kafka-topics.sh --bootstrap-server localhost:9092 --list"
```

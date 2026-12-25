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
| `local-up`, `local-up-detached` | Starts everything, with or without the logs |
| `local-down` | Stops everything; data is kept |
| `observe` | Adds Grafana on <http://localhost:42030> |
| `lounge-dev` | The lounge with hot reload |
| `realtime-reload` | Compiles Realtime again, one instance at a time |
| `check` | Types, lint and tests that need neither Docker nor a browser |
| `test` | The above, the Rust service, and the lounge in a real browser |
| `test-stack` | Whole evenings on the running stack: with an encore, with tickets, and with an uploaded video |
| `chaos-director` | Breaks the stack during a show |
| `chaos-box-office` | Kills services while a crowd buys tickets, then counts every point |
| `chaos-payments` | The same with cards: lost notifications, a gateway that is down, refunds that fail |
| `load-test` | 5,000 guests in one room; `./run.sh load-test --rooms 10` spreads them over ten and lets some change rooms |
| `measure-room` | Frame time, darkness and sound in all sceneries |

## Look inside

Addresses for a database client are `localhost` with the ports, name and password
of [`.env.local`](../.env.local). Or without installing anything:

```sh
docker exec -it ohlalalune-local-postgres-1 psql -U ohlalalune -d ohlalalune
docker exec -it ohlalalune-local-redis-1 redis-cli
docker exec -it ohlalalune-local-kafka-1 bash -c "/opt/kafka/bin/kafka-topics.sh --bootstrap-server localhost:9092 --list"
```

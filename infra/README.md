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

## Look inside

Addresses for a database client are `localhost` with the ports, name and password
of [`.env.local`](../.env.local). Or without installing anything:

```sh
docker exec -it ohlalalune-local-postgres-1 psql -U ohlalalune -d ohlalalune
docker exec -it ohlalalune-local-redis-1 redis-cli
docker exec -it ohlalalune-local-kafka-1 bash -c "/opt/kafka/bin/kafka-topics.sh --bootstrap-server localhost:9092 --list"
```

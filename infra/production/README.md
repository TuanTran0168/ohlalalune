# Production on one machine

The whole lounge on one always-on Linux machine with Docker Compose. Why one
machine, where it can be, and what can go wrong with it:
[running for free](../../agent-system/plans/architecture/free-deployment.md)
(Vietnamese).

## Before you start

- A machine that never sleeps, ARM or x86: [how big](#which-machine). Without a
  card for a rented machine, start on your own computer behind a tunnel:
  [the plan](../../agent-system/plans/architecture/free-deployment.md).
- Docker with Compose 2.24 or newer, and Git.
- A domain with two records pointing at the machine: `lounge.example.org` and
  `voice.lounge.example.org`. Without a domain of your own, `203-0-113-7.sslip.io`
  points at the address `203.0.113.7`, and so does `voice.203-0-113-7.sslip.io`.
- These ports open to everybody, in the firewall of the provider **and** of the
  machine: TCP 80, 443 and 7881, UDP 443 and 7882. Nothing else is published
  beyond the machine itself.

## Which machine

| | Smallest | Standard |
|---|---|---|
| For | Trying it out, friends, one or two rooms | Open to the public, several rooms at once |
| Guests at the same time | About 200 | About 1,000 |
| CPU | 2 | 4 |
| Memory | 4 GB, and 4 GB of swap | 8 GB |
| Disk | 40 GB SSD | 100 GB SSD |
| Network, songs by link | 100 Mbit/s | 200 Mbit/s |
| Recordings of your own | Sound only | Sound, and video for a small room |
| System | Ubuntu 24.04 LTS or Debian 12 | The same |

The smallest machine needs smaller databases. In `.env.production`, under MACHINE:

```txt
POSTGRES_SHARED_BUFFERS=256MB
POSTGRES_CACHE=1GB
KAFKA_HEAP_OPTS=-Xms256m -Xmx512m
```

On it, upload recordings outside of shows: converting one may take 1.5 GB. The
first build of the Rust service is slow there and may need the swap.

Measured on a fast desktop, with the services and the guests on the same machine:

| Guests in one room | Memory of all containers | Memory of Realtime |
|---|---|---|
| 0 | 2.2 GB | 0.1 GB |
| 200 | 2.3 GB | 0.1 GB |
| 1,000 | 2.6 GB | 0.3 GB |

The sizes above are **estimates** from these numbers, with room for the system,
the databases and slower processors. They have not been tried on a rented
machine. Measure yours with `make load-test` before you sell many tickets.

The network is mostly recordings. A guest needs about 2 kbit/s for the show
itself. A song by link comes from its own platform and costs nothing here. Your
own recording costs 160 kbit/s for sound and about 2 Mbit/s for video, for every
guest: 200 guests with video fill 400 Mbit/s. Past that, move the recordings
[to a store of their own](#moving-the-recordings-to-cloudflare-r2).

Above 1,000 guests, take 8 CPUs and 16 GB. 5,000 guests were
[held on one machine](../../tools/load-test/latest-report.md) in the load test.

## Start

```sh
git clone <this repository> ohlalalune && cd ohlalalune
infra/production/create-environment.sh lounge.example.org
docker compose --env-file .env.production -f infra/production/docker-compose.yaml up --build --detach
```

The first build takes a while, most of it for the Rust service. Caddy asks for
the certificates by itself. `.env.production` holds new passwords and is ignored
by Git. Keep a copy somewhere safe: the data cannot be opened without it. What can be
set, and what happens without it, is in
[`.env.production.example`](../../.env.production.example).

To save typing: `alias lounge='docker compose --env-file .env.production -f infra/production/docker-compose.yaml'`

| To | Do |
|---|---|
| Make an account for `/admin` | `lounge exec director-1 stage-manager create-staff --username lan --role manager` |
| Open the four music rooms of the house band, or bring them up to date after a change; the last one follows the hour | `lounge exec director-1 stage-manager seed-rooms /programmes/always-open-room.yaml /programmes/cellar-room.yaml /programmes/quiet-room.yaml /programmes/around-the-clock-room.yaml` |
| Open the rooms of Vietnamese ballads. Their videos are official ones on YouTube, but ask VCPMC whether a public site may show them first | `lounge exec director-1 stage-manager seed-rooms /programmes/ballad-room.yaml /programmes/masked-ballads-room.yaml /programmes/untold-love-room.yaml /programmes/misty-night-room.yaml` |
| Add an evening from a file | `lounge exec director-1 stage-manager import-programme --starts-in 2h /programmes/velvet-night.yaml` |
| See what runs | `lounge ps` |
| Follow the logs | `lounge logs --follow --tail 50` |
| See the numbers | `lounge --profile observability up --detach prometheus grafana`, then open port 42030 through an SSH tunnel |

Chat and voice are off. Read the legal part of the
[requirements](../../agent-system/plans/product/product-requirements.md) before
changing `CHAT_ELIGIBILITY`.

## Letters

Off until `.env.production` names a mail server. Any provider that speaks SMTP will
do; [Brevo](https://www.brevo.com/en/free-smtp-server/) gives 300 letters a day away.
Characters like `@` or `/` in the user name or password are written as `%40` and `%2F`.

```txt
SMTP_URL=smtps://user:password@smtp.example.org:465
MAIL_FROM=Ohlalalune <house@lounge.example.org>
```

The provider will ask for two or three DNS records of your domain. Without them most
letters end up as spam. Which letters are sent is decided in `/admin`, not here.

## Notices on phones

On by itself: `create-environment.sh` makes the key, and the push services of
browsers cost nothing and need no account. For an `.env.production` from before:

```sh
echo "PUSH_PRIVATE_KEY=$(openssl rand -hex 32)" >> .env.production
```

Keep the key. With another one every guest has to turn notices on again. The
Director only calls the push services of known browsers; `PUSH_EXTRA_SERVICES`
adds others, like `https://push.example.org`.

## Simulated guests

Off in every room until a manager invites them in `/admin`. They need nothing from
outside. To leave them out altogether, put an empty `COMPANY_ROOM_URLS=` into
`.env.production`. They only talk where guests may: see `CHAT_ELIGIBILITY`.

## Update

```sh
git pull
lounge build
lounge up --detach
```

Not during a show: with one machine the instances are replaced almost together.
Guests reconnect by themselves within seconds, and the music goes on meanwhile.

## Backups

The `backup` service saves both databases every day into
`infra/production/backups` and keeps two weeks. A backup on the same machine does
not survive the machine, so fetch it from another one, every day:

```sh
rsync --archive lounge.example.org:ohlalalune/infra/production/backups/ ./lounge-backups/
```

Restore into an empty database, with the services stopped:

```sh
lounge stop director-1 director-2 wallet-1 wallet-2
lounge exec -T postgres sh -c 'pg_restore --clean --if-exists --username "$POSTGRES_USER" --dbname ohlalalune' < ohlalalune-….dump
lounge exec -T postgres sh -c 'pg_restore --clean --if-exists --username "$POSTGRES_USER" --dbname ohlalalune_wallet' < ohlalalune_wallet-….dump
lounge start wallet-1 wallet-2 director-1 director-2
```

Recordings are not part of it. Keep the original files, or move the recordings
to a store that copies them.

## Moving the recordings to Cloudflare R2

When the disk is full, or guests far away wait too long. R2 speaks the same
protocol, so the services only need its address and keys as `OBJECT_STORE_*`, and
the proxy needs it instead of `object-store:8333`. Browsers would then upload to
R2 directly, which needs a CORS rule there and its address in the security policy
of the lounge. This has not been tried.

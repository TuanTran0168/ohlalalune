# Production on one machine

The whole lounge on one always-on Linux machine with Docker Compose. Why one
machine, why this one, and what can go wrong with it:
[running for free](../../agent-system/plans/architecture/free-deployment.md)
(Vietnamese).

## Before you start

- A machine that never sleeps, with 2 CPUs and 8 GB of memory or more, ARM or
  x86. Oracle Cloud Always Free is enough.
- Docker with Compose 2.24 or newer, and Git.
- A domain with two records pointing at the machine: `lounge.example.org` and
  `voice.lounge.example.org`. Without a domain of your own, `203-0-113-7.sslip.io`
  points at the address `203.0.113.7`, and so does `voice.203-0-113-7.sslip.io`.
- These ports open to everybody, in the firewall of the provider **and** of the
  machine: TCP 80, 443 and 7881, UDP 443 and 7882. Nothing else is published
  beyond the machine itself.

## Start

```sh
git clone <this repository> ohlalalune && cd ohlalalune
infra/production/create-environment.sh lounge.example.org
docker compose --env-file .env.production -f infra/production/docker-compose.yaml up --build --detach
```

The first build takes a while, most of it for the Rust service. Caddy asks for
the certificates by itself. `.env.production` holds new passwords and is ignored
by Git. Keep a copy somewhere safe: the data cannot be opened without it.

To save typing: `alias lounge='docker compose --env-file .env.production -f infra/production/docker-compose.yaml'`

| To | Do |
|---|---|
| Make an account for `/admin` | `lounge exec director-1 stage-manager create-staff --username lan --role manager` |
| Open the three music rooms of the house band | `lounge exec director-1 stage-manager import-programme /programmes/always-open-room.yaml /programmes/cellar-room.yaml /programmes/quiet-room.yaml` |
| Open the room of Vietnamese ballads. Its videos are official ones on YouTube, but ask VCPMC whether a public site may show them first | `lounge exec director-1 stage-manager import-programme /programmes/ballad-room.yaml` |
| Add an evening from a file | `lounge exec director-1 stage-manager import-programme --starts-in 2h /programmes/velvet-night.yaml` |
| See what runs | `lounge ps` |
| Follow the logs | `lounge logs --follow --tail 50` |
| See the numbers | `lounge --profile observability up --detach prometheus grafana`, then open port 3030 through an SSH tunnel |

Chat and voice are off. Read the legal part of the
[requirements](../../agent-system/plans/product/product-requirements.md) before
changing `CHAT_ELIGIBILITY`.

## Tickets by card, in test mode

Off until `.env.production` has a test key of Stripe. Live keys are refused.

```txt
STRIPE_SECRET_KEY=sk_test_…
STRIPE_WEBHOOK_SECRET=whsec_…
```

The second line is optional. With it, tell Stripe to send notifications to
`https://lounge.example.org/api/v1/payment-notifications`; without it payments are
found within 20 seconds. Set the key only when every service has been updated, and
before going back to a version from before card payments make sure that no order is
waiting for a card or a refund: the old one does not know them.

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

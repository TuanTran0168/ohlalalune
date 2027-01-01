# Wallet

Keeps the points of the guests and carries out every command exactly once. Written
in Go. It has a database of its own and no HTTP interface for guests: it speaks only
through Kafka.

Points are not money. They are given away, and cannot be bought or changed back.

## Buying a ticket

The place belongs to the Director and the points to the wallet, so no transaction can
cover both. A saga does: every step is saved, and can be repeated or taken back.

```mermaid
sequenceDiagram
  participant B as Browser
  participant D as Director
  participant K as Kafka
  participant W as Wallet
  B->>D: buy, with an order number the browser chose
  D->>D: hold a place + "charge", one transaction
  D-->>B: awaiting payment
  D->>K: charge 40 points for this order
  K->>W: charge 40 points for this order
  W->>W: ledger + answer, one transaction. A repeated command gets the same answer
  W->>K: charged, or not enough points
  K->>D: charged, or not enough points
  D->>D: ticket issued, or place released
```

If no answer comes within two minutes the Director releases the place. A charge that
arrives after its time is declined, and one that was made after all is refunded.

## The rules

| Command | Declined when |
|---|---|
| `charge` | It is too late, or there are not enough points |
| `refund` | There is no open charge of exactly this amount. The caller is never believed blindly |
| `gift` | The balance would pass 1,000,000 |

Every command is stored together with its answer, and a balance only moves with an entry
in the ledger. Everything that can go wrong is in the
[box office design](../../agent-system/plans/architecture/box-office-design.md).

## If it fails

Orders wait in Kafka and are finished when it is back; nobody loses a point or a place.
`./run.sh chaos-box-office` kills services while a crowd buys tickets and then counts every
point. To check the ledger at any time:

```sh
docker exec ohlalalune-wallet-1 go run ./cmd/ledger-audit
```

## Find your way

| Folder | What is there |
|---|---|
| [`internal/domain/wallet`](internal/domain/wallet/wallet.go) | All rules, in one file |
| `internal/application` | One use case: carry out a command |
| `internal/adapters` | Kafka, and PostgreSQL with its migrations |
| `cmd` | `service`, `migrate`, `ledger-audit` |

Every setting is in [`.env.local`](.env.local), and for a server in
[`.env.production.example`](.env.production.example). Port 9090 has `/readyz` and `/metrics`.
What is forgotten, and after how long: [`housekeeping.yaml`](housekeeping.yaml).

```sh
go test ./...
```

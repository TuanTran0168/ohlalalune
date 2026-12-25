# Wallet

Keeps the points of the guests, and takes payments by card. Every command is carried
out exactly once. Written in Go. It has a database of its own and no HTTP interface for
guests: it speaks through Kafka, and with the payment gateway.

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

## Paying by card

Off without a key. The gateway is Stripe **in test mode only**: the service does not
start with a live key. In the local stack a [pretended Stripe](../../tools/pretend-stripe)
answers, so everything below runs without an account.

```mermaid
sequenceDiagram
  participant D as Director
  participant W as Wallet
  participant G as Gateway
  D->>W: open a payment for this order (Kafka)
  W->>W: write down what is wanted
  W->>G: open a page, with a key that makes repeating harmless
  W->>D: open, here is the page
  Note over G: the guest pays there
  G-->>W: something happened
  W->>G: what is true now?
  W->>D: paid
```

- **What is wanted is saved before the gateway is asked,** and no transaction is open while
  it thinks. A crash in between is finished by the other instance.
- **A notification is only a doorbell.** The gateway is always asked, so lost, repeated and
  forged notifications change nothing.
- **Only the gateway can say "not paid".** An order is given up after the page is closed there.
- **Every hour both books are compared.** `payment_differences` should be 0; to check now:

```sh
docker exec ohlalalune-local-wallet-1-1 go run ./cmd/payment-audit
```

To use Stripe's own sandbox, put your test key into `.env.stripe`, as described in the
[payments design](../../agent-system/plans/architecture/payments-design.md#10-thử-với-stripe-thật-chế-độ-thử),
which also lists everything that can go wrong.

## If it fails

Orders wait in Kafka and are finished when it is back; nobody loses a point or a place.
`./run.sh chaos-box-office` kills services while a crowd buys tickets and then counts every
point. `./run.sh chaos-payments` does the same with cards, lost notifications and a gateway
that is down. To check the ledger at any time:

```sh
docker exec ohlalalune-local-wallet-1-1 go run ./cmd/ledger-audit
```

## Find your way

| Folder | What is there |
|---|---|
| [`internal/domain/wallet`](internal/domain/wallet/wallet.go) | The rules of points, in one file |
| [`internal/domain/payment`](internal/domain/payment/payment.go) | The rules of a card payment: its states, and what to do next |
| `internal/application` | Carry out a command, run errands at the gateway, compare the books |
| `internal/adapters` | Kafka, Stripe, and PostgreSQL with its migrations |
| `cmd` | `service`, `migrate`, `ledger-audit`, `payment-audit` |

`DATABASE_URL` and `KAFKA_BROKERS` are required; the rest is in
[`service.go`](internal/bootstrap/service.go). Port 9090 has `/readyz` and `/metrics`.

```sh
go test ./...
```

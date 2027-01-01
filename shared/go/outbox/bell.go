package outbox

import (
	"context"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
)

// Bell tells the relays of this process that a message is waiting, so that they
// need not ask the database again and again.
//
// PostgreSQL could do this with NOTIFY, but it lets transactions that notify
// commit only one after the other, and a crowd buying tickets would queue there.
type Bell struct{ shards [Shards]chan struct{} }

func NewBell() *Bell {
	bell := &Bell{}
	for shard := range bell.shards {
		bell.shards[shard] = make(chan struct{}, 1)
	}
	return bell
}

// ring never waits. Ringing twice before the relay looks is ringing once.
func (bell *Bell) ring(shard int) {
	select {
	case bell.shards[shard] <- struct{}{}:
	default:
	}
}

// Transact runs work in a transaction, and rings for what it wrote with Write
// once that is committed.
func (bell *Bell) Transact(ctx context.Context, pool *pgxpool.Pool, work func(transaction pgx.Tx) error) error {
	written := map[int]struct{}{}
	err := pgx.BeginFunc(ctx, pool, func(transaction pgx.Tx) error {
		return work(notedTransaction{transaction, written})
	})
	if err != nil {
		return err
	}
	for shard := range written {
		bell.ring(shard)
	}
	return nil
}

// notedTransaction remembers which shards got a message.
type notedTransaction struct {
	pgx.Tx
	written map[int]struct{}
}

func (transaction notedTransaction) note(shard int) { transaction.written[shard] = struct{}{} }
